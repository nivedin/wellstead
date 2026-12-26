Pod::Spec.new do |s|
  s.name           = 'LaunchStatusBar'
  s.version        = '1.0.0'
  s.summary        = 'Keeps the status bar white over the splash screen, as the launch screen has it'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Wellstead'
  s.homepage       = 'https://github.com/nivedin/wellstead'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.source_files = '*.swift'
end
