const { createHash } = require('crypto');
const fs = require('fs');
const path = require('path');
const { IOSConfig, withFinalizedMod, withXcodeProject } = require('expo/config-plugins');

const NAME = 'SplashScreenLogo';
const SET = `Images.xcassets/${NAME}.imageset`;
const SIZES = ['', '@2x', '@3x'];

/** What the logo's files are called, by the picture itself. */
function nameOf(source) {
  const picture = fs.readFileSync(path.join(source, SET, 'image@3x.png'));
  return `LaunchLogo-${createHash('sha256').update(picture).digest('hex').slice(0, 8)}`;
}

/**
 * Takes the launch screen's logo out of the asset catalog, where `expo-splash-screen` puts it, into files of its own.
 * iOS draws the launch screen from the catalog it first read for an app, through every update and even after the app has
 * been removed, until the phone restarts: with a new logo in there it goes on showing the old one, and under another
 * name none at all. It reads a file it hasn't seen, so a new logo has to have a new name.
 */
module.exports = function withLaunchLogo(config) {
  config = withXcodeProject(config, (xcode) => {
    const { modRequest, modResults: project } = xcode;
    const groupName = modRequest.projectName;
    const name = nameOf(path.join(modRequest.platformProjectRoot, groupName));
    for (const size of SIZES) {
      const filepath = `${groupName}/${name}${size}.png`;
      IOSConfig.XcodeUtils.addResourceFileToGroup({ filepath, groupName, isBuildFile: true, project });
    }
    return xcode;
  });
  // Last, once the pictures and the storyboard are both there.
  return withFinalizedMod(config, [
    'ios',
    (ios) => {
      const { platformProjectRoot, projectName } = ios.modRequest;
      const source = path.join(platformProjectRoot, projectName);
      const name = nameOf(source);
      const storyboard = path.join(source, 'SplashScreen.storyboard');
      const screen = fs.readFileSync(storyboard, 'utf8').replaceAll(`"${NAME}"`, `"${name}"`);
      if (!screen.includes(`image="${name}"`)) {
        throw new Error('plugins/launch-logo.js found no logo in SplashScreen.storyboard: its template has changed.');
      }
      fs.writeFileSync(storyboard, screen);
      for (const size of SIZES) {
        fs.renameSync(path.join(source, SET, `image${size}.png`), path.join(source, `${name}${size}.png`));
      }
      fs.rmSync(path.join(source, SET), { recursive: true });
      return ios;
    },
  ]);
};
