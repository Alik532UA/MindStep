/**
 * Усе, що гра бере з Firebase SDK, — ЄДИНИЙ модуль, який тягне його важкий код.
 *
 * Імпортується лише динамічно, з `firebaseSdk.ts`: статичний імпорт звідси
 * повернув би SDK у критичний шлях. Перелік поіменний, а не `export *`: так
 * збирач викидає решту SDK.
 *
 * Realtime Database має однойменний із Firestore `serverTimestamp`, тож він
 * названий із префіксом.
 */
export { getApps, initializeApp } from 'firebase/app';
export {
	connectAuthEmulator,
	deleteUser,
	EmailAuthProvider,
	getAuth,
	GoogleAuthProvider,
	linkWithCredential,
	linkWithPopup,
	onAuthStateChanged,
	reauthenticateWithCredential,
	reauthenticateWithPopup,
	sendPasswordResetEmail,
	signInAnonymously,
	signInWithCredential,
	signInWithEmailAndPassword,
	signInWithPopup,
	signOut,
	updatePassword,
	updateProfile
} from 'firebase/auth';
export {
	addDoc,
	collection,
	connectFirestoreEmulator,
	deleteDoc,
	deleteField,
	doc,
	getDoc,
	getDocs,
	getFirestore,
	limit,
	onSnapshot,
	orderBy,
	query,
	runTransaction,
	serverTimestamp,
	setDoc,
	Timestamp,
	updateDoc,
	where,
	writeBatch
} from 'firebase/firestore';
export {
	connectDatabaseEmulator,
	forceWebSockets,
	getDatabase,
	onDisconnect,
	onValue,
	ref,
	serverTimestamp as rtdbServerTimestamp,
	set
} from 'firebase/database';
