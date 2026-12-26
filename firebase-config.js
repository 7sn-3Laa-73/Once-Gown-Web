/**
 * Once Gown - Firebase Backend Integration
 * Connected to Firebase Project: oncegown-fb1fc
 * Collection: `dresses`
 */

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyDjP1_MBSaMwK5iKVXHN8hpATQbyG7oDfc",
  authDomain: "oncegown-fb1fc.firebaseapp.com",
  projectId: "oncegown-fb1fc",
  storageBucket: "oncegown-fb1fc.firebasestorage.app",
  messagingSenderId: "22004551283",
  appId: "1:22004551283:web:08cb7489ccdaf43ba02406",
  measurementId: "G-GVFH1SV089"
};

let firebaseApp = null;
let db = null;
let analytics = null;

function initFirebaseBackend() {
  try {
    if (typeof firebase !== 'undefined') {
      if (!firebase.apps.length) {
        firebaseApp = firebase.initializeApp(firebaseConfig);
      } else {
        firebaseApp = firebase.app();
      }
      db = firebase.firestore();
      // Local cache: repeat visits show the catalogue instantly, then sync only changes
      try {
        db.settings({ cacheSizeBytes: firebase.firestore.CACHE_SIZE_UNLIMITED });
        db.enablePersistence({ synchronizeTabs: true }).catch(err => console.warn('Firestore cache disabled:', err.code));
      } catch (e) { console.warn('Firestore cache setup skipped:', e.message); }
      if (firebase.analytics) {
        analytics = firebase.analytics();
      }
      console.log(' [Once Gown] Successfully connected to Firebase Backend!');
      console.log(' Firestore Project ID:', firebaseConfig.projectId);
      console.log(' Target Collection: dresses');
    } else {
      console.warn('⚠️ Firebase SDK loading... waiting for script tags.');
    }
  } catch (err) {
    console.error(' Firebase Connection Error:', err);
  }
}

// Initialize on script execute
initFirebaseBackend();

/**
 * Save Dress Submission Payload directly to Firestore `dresses` collection
 * @param {Object} payload Complete dress submission data
 * @returns {Promise<string>} Created Document ID
 */
async function saveDressToFirestore(payload) {
  // Ensure DB connection
  if (!db) {
    initFirebaseBackend();
  }

  if (!db) {
    console.warn('⚠️ Firestore offline fallback mode. Generating offline doc ID.');
    return 'offline_doc_' + Date.now();
  }

  try {
    console.log('🚀 Sending dress submission payload to Firestore collection "dresses"...');
    // Owner contact details go to a separate admin-only collection
    const PRIVATE_FIELDS = ['ownerName', 'phone', 'secondPhone', 'address'];
    const publicPayload = { ...payload };
    const privatePayload = {};
    PRIVATE_FIELDS.forEach(k => {
      privatePayload[k] = payload[k] || '';
      delete publicPayload[k];
    });

    // Photos live in dresses/{id}/photos (see gown-data.js) so gown lists stay small and load fast
    const allImages = Array.isArray(publicPayload.images) ? publicPayload.images : [];
    const thumb = allImages.length ? await makeGownThumb(allImages[0]) : '';
    publicPayload.images = [];
    publicPayload.imageCount = allImages.length;
    publicPayload.hasThumb = Boolean(thumb);

    const dressRef = db.collection('dresses').doc();
    const batch = db.batch();
    batch.set(dressRef, publicPayload);
    batch.set(db.collection('dresses_private').doc(dressRef.id), privatePayload);
    allImages.forEach((data, i) => {
      batch.set(dressRef.collection('photos').doc(gownPhotoId(i)), { order: i, data });
    });
    if (thumb) batch.set(dressRef.collection('photos').doc('thumb'), { data: thumb });
    await batch.commit();
    console.log('🎉 SUCCESS! Document saved in Firestore with ID:', dressRef.id);
    return dressRef.id;
  } catch (error) {
    console.error('❌ Error writing document to Firestore:', error);
    // Throw error so app UI can inform user
    throw new Error('فشل الحفظ في قاعدة البيانات Firebase: ' + (error.message || 'يرجى التأكد من قواعد Firestore Rules'));
  }
}
