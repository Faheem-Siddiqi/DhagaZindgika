import { app, auth } from "./firebase";
import { action } from "./api";
import { storageEnabled } from "./features";
import { en as s } from "./strings";
import type { FirebaseStorage } from "firebase/storage";

let instance: FirebaseStorage | undefined;
async function clientStorage() {
  if (!storageEnabled) throw Error(s.storageDisabled);
  const sdk = await import("firebase/storage");
  if (!instance) {
    instance = sdk.getStorage(app);
    if (process.env.NEXT_PUBLIC_USE_EMULATORS === "true")
      sdk.connectStorageEmulator(instance, "127.0.0.1", 9199);
  }
  return { sdk, storage: instance };
}
export async function loadVoice(path: string) {
  const { sdk, storage } = await clientStorage();
  return sdk.getBlob(sdk.ref(storage, path), 5 * 1024 * 1024);
}
export async function sendVoice(id: string, blob: Blob) {
  if (!storageEnabled) throw Error(s.storageDisabled);
  const uid = auth.currentUser?.uid;
  if (!uid) throw Error(s.startSession);
  const file = crypto.randomUUID();
  await action("upload", { id, file });
  const { sdk, storage } = await clientStorage();
  const path = `voices/${id}/${uid}/${file}.webm`;
  await sdk.uploadBytes(sdk.ref(storage, path), blob, {
    contentType: "audio/webm",
  });
  return action("message", { id, kind: "voice", path });
}
