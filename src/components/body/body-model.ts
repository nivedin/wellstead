import { Asset } from 'expo-asset';
import { File } from 'expo-file-system';

/** The bytes of `assets/body/body.bin`. */
export async function readModel() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- how Metro bundles an asset
  const asset = await Asset.fromModule(require('../../../assets/body/body.bin')).downloadAsync();
  return new File(asset.localUri ?? asset.uri).arrayBuffer();
}
