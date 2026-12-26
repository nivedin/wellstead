import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

/** A file read once and kept: the body is drawn on several pages, and its files are 1.4 to 1.9 MB. */
function kept(asset: number) {
  let bytes: Promise<ArrayBuffer> | null = null;
  return () => {
    if (!bytes) {
      bytes = (async () => {
        const { localUri, uri } = await Asset.fromModule(asset).downloadAsync();
        return new File(localUri ?? uri).arrayBuffer();
      })();
      // A failed read is tried again next time.
      bytes.catch(() => (bytes = null));
    }
    return bytes;
  };
}

/* eslint-disable @typescript-eslint/no-require-imports -- how Metro bundles an asset */
/** The bytes of `assets/body/body.bin`, which the live body and the clips move. */
export const readModel = kept(require('../../../assets/body/body.bin'));
/** The bytes of `assets/body/body-lit.bin`, the body standing by one lamp. */
export const readLitModel = kept(require('../../../assets/body/body-lit.bin'));
/** The bytes of `assets/body/turntable.bin`, the body on Profile's turntable. */
export const readTurntableModel = kept(require('../../../assets/body/turntable.bin'));
