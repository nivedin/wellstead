const { withGradleProperties } = require('expo/config-plugins');

// Merging the app's compiled code needs more than Gradle's default 2 GB once Health Connect is in.
module.exports = (config) =>
  withGradleProperties(config, (config) => {
    const jvmargs = config.modResults.find((p) => p.type === 'property' && p.key === 'org.gradle.jvmargs');
    if (jvmargs) jvmargs.value = '-Xmx4096m -XX:MaxMetaspaceSize=1024m';
    return config;
  });
