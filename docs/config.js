// ===== Konfigurasi AEIN =====
// Nilai dari Firebase Console > Project settings > Your apps. Nilai ini memang publik (aman);
// keamanan data diatur oleh Firestore Rules (hanya 2 email yang diizinkan).
window.AEIN_CONFIG = {
  firebase: {
    apiKey: 'AIzaSyBfjo0nWFOBbwPwXCH9jD_CCDfGPQNFPPI',
    authDomain: 'aein-e9640.firebaseapp.com',
    projectId: 'aein-e9640',
    storageBucket: 'aein-e9640.firebasestorage.app',
    messagingSenderId: '252989697722',
    appId: '1:252989697722:web:82a7ded4ad829ac0765c83',
  },
  householdId: 'aein',
  allowSignup: false, // true = tampilkan tombol Daftar (aktifkan juga sign-up di Firebase)
  stockApiUrl: '', // opsional; bisa juga diisi lewat menu Atur di aplikasi
  version: '202612160817',
};
