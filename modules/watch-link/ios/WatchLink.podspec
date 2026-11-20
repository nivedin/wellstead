Pod::Spec.new do |s|
  s.name           = 'WatchLink'
  s.version        = '1.0.0'
  s.summary        = "The iPhone's end of WatchConnectivity, for the Apple Watch app"
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Wellstead'
  s.homepage       = 'https://github.com/nivedin/wellstead'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WatchConnectivity', 'CryptoKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  # Envelope.swift links to the watch app's own, in targets/watch/Core, so both ends read one envelope.
  s.source_files = '*.swift'
end
