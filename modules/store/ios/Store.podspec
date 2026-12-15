Pod::Spec.new do |s|
  s.name           = 'Store'
  s.version        = '1.0.0'
  s.summary        = 'Sells Wellstead Plus in the App Store, with StoreKit 2'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Wellstead'
  s.homepage       = 'https://github.com/nivedin/wellstead'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'StoreKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '*.swift'
end
