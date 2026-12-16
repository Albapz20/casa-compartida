import { initializeApp } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDS6fwrp4cH17SjRB5TfAKpmdMvedEtrR4",
  authDomain: "casa-compartida-6a55c.firebaseapp.com",
  projectId: "casa-compartida-6a55c",
  storageBucket: "casa-compartida-6a55c.firebasestorage.app",
  messagingSenderId: "323878864062",
  appId: "1:323878864062:web:75d7d46bf92d316bbf8aef",
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);