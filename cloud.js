import { firebaseConfig } from './config.js';

export const configured = ['apiKey', 'authDomain', 'projectId', 'appId'].every((key) => !!firebaseConfig[key]);
let auth, db, authApi, storeApi;

export async function connect(onUser) {
  if (!configured) return;
  const [appApi, authModule, firestoreModule] = await Promise.all([
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js'),
    import('https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js')
  ]);
  authApi = authModule;
  storeApi = firestoreModule;
  const app = appApi.initializeApp(firebaseConfig);
  auth = authApi.getAuth(app);
  db = storeApi.getFirestore(app);
  authApi.onAuthStateChanged(auth, onUser);
}

export function currentUser() { return auth?.currentUser; }
export function signInGuest() { return authApi.signInAnonymously(auth); }
export function signInAdmin() { return authApi.signInWithPopup(auth, new authApi.GoogleAuthProvider()); }

const tournamentRef = (code) => storeApi.doc(db, 'tournaments', code);
const tipsRef = (code) => storeApi.collection(db, 'tournaments', code, 'tips');
const playersRef = (code) => storeApi.collection(db, 'tournaments', code, 'players');

export function listen(code, onTournament, onTips, onPlayers, onError) {
  const offTournament = storeApi.onSnapshot(tournamentRef(code), (snapshot) => onTournament(snapshot.exists() ? snapshot.data() : null), onError);
  const offTips = storeApi.onSnapshot(tipsRef(code), (snapshot) => onTips(snapshot.docs.map((item) => item.data())), onError);
  const offPlayers = storeApi.onSnapshot(playersRef(code), (snapshot) => onPlayers(snapshot.docs.map((item) => item.data())), onError);
  return () => { offTournament(); offTips(); offPlayers(); };
}

function payload(state, adminUid) {
  const matches = [...state.matches, ...(state.final ? [state.final] : [])];
  const plainMatch = ({ timer, ...match }) => ({ ...match, tips: [] });
  return {
    adminUid,
    teamCount: state.teamCount || state.teams.length,
    teams: state.teams,
    teamIds: state.teams.map((team) => team.id),
    matches: state.matches.map(plainMatch),
    final: state.final ? plainMatch(state.final) : null,
    blockTimes: state.blockTimes,
    locked: Object.fromEntries(matches.map((match) => [match.id, !!(match.tipsLocked || match.result)])),
    matchTeams: Object.fromEntries(matches.map((match) => [match.id, [match.a, match.b]]))
  };
}

export function createTournament(code, state) {
  return storeApi.setDoc(tournamentRef(code), payload(state, currentUser().uid));
}
export function saveTournament(code, state) {
  return storeApi.updateDoc(tournamentRef(code), payload(state, state.adminUid));
}
export function saveTip(code, match, tip) {
  const id = `${match.id}_${tip.teamId}_${match.a}_${match.b}`;
  return storeApi.setDoc(storeApi.doc(tipsRef(code), id), { ...tip, matchId: match.id, a: match.a, b: match.b, uid: currentUser().uid });
}
export async function registerPlayer(code, nickname) {
  const snapshot = await storeApi.getDoc(tournamentRef(code));
  if (!snapshot.exists()) throw new Error('Turniercode nicht gefunden.');
  if (snapshot.data().teams.length) return false;
  return storeApi.setDoc(storeApi.doc(playersRef(code), currentUser().uid), { uid: currentUser().uid, nickname });
}
