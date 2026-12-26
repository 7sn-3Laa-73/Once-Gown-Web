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

    // Only the cover photo stays on the dress document, so lists load fast.
    // The other photos live in dresses/{id}/photos and are fetched when someone flips to them.
    const allImages = Array.isArray(publicPayload.images) ? publicPayload.images : [];
    publicPayload.images = allImages.slice(0, 1);
    publicPayload.imageCount = allImages.length;

    const dressRef = db.collection('dresses').doc();
    const batch = db.batch();
    batch.set(dressRef, publicPayload);
    batch.set(db.collection('dresses_private').doc(dressRef.id), privatePayload);
    allImages.slice(1).forEach((data, i) => {
      batch.set(dressRef.collection('photos').doc(String(i + 1).padStart(3, '0')), { order: i + 1, data });
    });
    await batch.commit();
    console.log('🎉 SUCCESS! Document saved in Firestore with ID:', dressRef.id);
    return dressRef.id;
  } catch (error) {
    console.error('❌ Error writing document to Firestore:', error);
    // Throw error so app UI can inform user
    throw new Error('فشل الحفظ في قاعدة البيانات Firebase: ' + (error.message || 'يرجى التأكد من قواعد Firestore Rules'));
  }
}


/**
 * Load the extra (non-cover) photos of a dress, in order.
 * @param {string} dressId
 * @returns {Promise<string[]>}
 */
async function loadExtraPhotos(dressId) {
  const snap = await db.collection('dresses').doc(dressId).collection('photos').orderBy('order').get();
  return snap.docs.map(d => d.data().data);
}
