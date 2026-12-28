Pod::Spec.new do |s|
  s.name           = 'HomeWidgets'
  s.version        = '1.0.0'
  s.summary        = 'What the app tells its widgets and the workout on the Lock Screen, and what was tapped on them'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Wellstead'
  s.homepage       = 'https://github.com/nivedin/wellstead'
  s.platforms      = { :ios => '17.0' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'ActivityKit', 'AppIntents', 'UserNotifications', 'WidgetKit'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  # All but the two modules link to the widgets' own, in targets/widgets: iOS runs a tap on the workout in the app, with the
  # code it was drawn by.
  s.source_files = '*.swift'
end
