import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

/** Read once and kept: the body is drawn on several pages, and its file is 1.8 MB. */
let model: Promise<ArrayBuffer> | null = null;

/** The bytes of `assets/body/body.bin`. */
export function readModel() {
  if (!model) {
    model = (async () => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- how Metro bundles an asset
      const asset = await Asset.fromModule(require('../../../assets/body/body.bin')).downloadAsync();
      return new File(asset.localUri ?? asset.uri).arrayBuffer();
    })();
    // A failed read is tried again next time.
    model.catch(() => (model = null));
  }
  return model;
}
