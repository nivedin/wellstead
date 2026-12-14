# Voice logging for workouts: technical options (speech-to-text and parsing), December 2026

Scope: how to turn "bench 80 for 8" or "add Romanian deadlift" into structured sets on iPhone, Android, Apple Watch and Wear OS, for an Expo SDK 58 / RN 0.88 app with a Cloudflare Worker that already calls Claude with JSON-schema output. Researched 2026-12-14.

Context checked in the repo:
- `package.json`: `expo ~58.0.23`, `react-native 0.88.1`, `expo-audio ~58.0.11`.
- `app.json` configures the `expo-audio` plugin with `"microphonePermission": false` and `"recordAudioAndroid": false`. The app ships with no microphone permission today, so any voice feature adds a new permission prompt, a new Info.plist string and a privacy-label change.
- In the `dailygoals-main` worktree (Plus branch), `server/src/ai.ts` calls `claude-sonnet-5-5` with `output_config: { format: { type: 'json_schema', schema }, effort }`. That is the existing path a transcript-to-JSON call would reuse.

## 1. Speech-to-text options and their current APIs

### Takeaway
On phones, the free on-device recognizers are good enough for short commands: Apple `SpeechAnalyzer` + `DictationTranscriber` (iOS 26+, with contextual strings and a custom language model) and Android `SpeechRecognizer` (on-device from API 31, biasing strings from API 33). Cloud STT costs $0.0005 to $0.017 per minute, so roughly $0.00005 to $0.0015 for a 5-second command. The best cloud model on degraded audio (AssemblyAI Universal 3.x) keeps WER near 3% where others reach 10 to 18%. On watches the picture differs: Apple's Speech framework doesn't list watchOS at all, and Wear OS offers only the system recognizer activity.

### Cited Findings

**Apple: SpeechAnalyzer family (iOS 26+)**
- `SpeechTranscriber` is "a speech-to-text transcription module that's appropriate for normal conversation and general purposes". Availability: iOS/iPadOS/macOS/Mac Catalyst/tvOS/visionOS 26.0. **watchOS is not listed.** Apple says to check `isAvailable`/`supportedLocales` and, if the device lacks support, "consider disabling the feature or using `DictationTranscriber` instead." — [Apple: SpeechTranscriber](https://developer.apple.com/tutorials/data/documentation/speech/speechtranscriber.md)
- `DictationTranscriber` "uses the same speech-to-text machine learning models as system dictation features do, or as `SFSpeechRecognizer` does when it is configured for on-device operation", and is "compatible with older devices". Availability: iOS/iPadOS/macOS/Mac Catalyst/visionOS 26.0. **watchOS is not listed.** — [Apple: DictationTranscriber](https://developer.apple.com/tutorials/data/documentation/speech/dictationtranscriber.md)
- `DictationTranscriber` offers three accuracy levers: (1) bias toward words with `AnalysisContext.contextualStrings` set on the `SpeechAnalyzer`; (2) "supply custom vocabulary" with an `SFSpeechLanguageModel` plus the `customizedLanguage(modelConfiguration:)` content hint; (3) content hints such as `farField` "to improve accuracy of distant speech". — [Apple: DictationTranscriber](https://developer.apple.com/tutorials/data/documentation/speech/dictationtranscriber.md)
- Developer reports from the iOS 26 period say contextual strings help only `DictationTranscriber`, not `SpeechTranscriber`. — [Apple Developer Forums thread 801877](https://developer.apple.com/forums/thread/801877); [Forums thread 811083](https://developer.apple.com/forums/thread/811083). The current `SpeechTranscriber` doc page lists no context or custom-vocabulary API, which is consistent with those reports — [Apple: SpeechTranscriber](https://developer.apple.com/tutorials/data/documentation/speech/speechtranscriber.md)
- Apple's iOS 27 sample "Recognizing speech in live audio" uses `SpeechAnalyzer` + `DictationTranscriber` (preset `progressiveLongDictation`), the new iOS 27 `CaptureInputSequenceProvider` (which sets up the capture session and audio conversion so no engine taps are needed), and `AssetInventory` to download models. It builds a custom language model with `SFCustomLanguageModelData`. The DSL supports `PhraseCount`, template expansion (`"<piece> to <royal> <piece> <rank>"` with classes, count 10,000) and `CustomPronunciation(grapheme:phonemes:)`. It then calls `SFSpeechLanguageModel.prepareCustomLanguageModel(for:configuration:)`. The sample "doesn't run in the iOS Simulator". — [Apple sample: Recognizing speech in live audio](https://developer.apple.com/tutorials/data/documentation/speech/recognizing-speech-in-live-audio.md)
  - This template mechanism fits gym grammar directly, for example `"<exercise> <weight> for <reps>"` with classes filled from the exercise library. That is an inference; Apple's sample uses chess.
- `SFCustomLanguageModelData` dates from iOS 17. `SpeechAnalyzer`, `DictationTranscriber` and `AssetInventory` date from iOS 26. — [same sample](https://developer.apple.com/tutorials/data/documentation/speech/recognizing-speech-in-live-audio.md)

**Apple: SFSpeechRecognizer (legacy, iOS 10+)**
- Platforms: iOS, iPadOS, Mac Catalyst, macOS, visionOS. **Not watchOS.** — [Apple: SFSpeechRecognizer](https://developer.apple.com/tutorials/data/documentation/speech/sfspeechrecognizer.md)
- Limits Apple documents: "Because speech recognition is a network-based service, limits are enforced... Individual devices may be limited in the number of recognitions that can be performed per day, and each app may be throttled globally"; "Plan for a one-minute limit on audio duration". `supportsOnDeviceRecognition` says whether it can work without network access. — [Apple: SFSpeechRecognizer](https://developer.apple.com/tutorials/data/documentation/speech/sfspeechrecognizer.md)
- Apple's guidance: "**Do not perform speech recognition on private or sensitive information**... Don't send passwords, health or financial data, and other sensitive speech for recognition." This refers to the network path. — [Apple: SFSpeechRecognizer](https://developer.apple.com/tutorials/data/documentation/speech/sfspeechrecognizer.md)

**Apple Watch (watchOS)**
- None of `SFSpeechRecognizer`, `SpeechTranscriber` or `DictationTranscriber` lists watchOS in its availability metadata (see the three Apple pages above).
- A 2021 forum thread says SFSpeechRecognizer was "still not implemented on watchOS 8". — [Apple Developer Forums 682508](https://developer.apple.com/forums/thread/682508)
- Watch dictation is a system input feature, not a developer speech API. A SwiftUI `TextField` gets the system input sheet, which offers dictation. — [WWDC16 session 509](https://developer.apple.com/videos/play/wwdc2016/509/) (old). User reports describe dictation failing on watchOS 26.2 (Series 10, Ultra) and not being available in all languages. — [Apple Community thread 256148833](https://discussions.apple.com/thread/256148833?page=1) (anecdotal)

**Android: platform SpeechRecognizer**
- `SpeechRecognizer.createOnDeviceSpeechRecognizer` was added in API 31 (Android 12). — [Android API diff 31](https://developer.android.com/sdk/api_diff/31/changes/android.speech.SpeechRecognizer)
- `RecognizerIntent.EXTRA_BIASING_STRINGS`, "optional list of strings the recognizer should bias its results toward", was added in API 33 (Android 13). — [Android API diff 33](https://developer.android.com/sdk/api_diff/33/changes/android.speech.RecognizerIntent); [RecognizerIntent reference](https://developer.android.com/reference/android/speech/RecognizerIntent)
- `checkRecognitionSupport` and `triggerModelDownload` handle on-device language models. Callers must `destroy()` the recognizer. — [SpeechRecognizer reference](https://developer.android.com/reference/android/speech/SpeechRecognizer.html)
- Unverified: I found no Google statement on whether the on-device recognizer actually honours `EXTRA_BIASING_STRINGS`. expo-speech-recognition's README says contextual strings "reportedly work better on iOS". — [jamsch/expo-speech-recognition](https://github.com/jamsch/expo-speech-recognition)

**Android: ML Kit GenAI Speech Recognition**
- Two modes. Basic is "a conventional on-device model" similar to the platform SpeechRecognizer, needs API 31+, and is "not bound to a specific platform version". Advanced uses Gemini Nano and is "available on Pixel 10 devices, with more devices in development". Input is the mic or a file descriptor. Output is a stream of partial then final text. Package `com.google.mlkit:genai-speech-recognition:1.0.0-alpha2` (alpha1 on some localized pages). — [ML Kit GenAI Speech Recognition](https://developers.google.com/ml-kit/genai/speech-recognition/android)
- The ML Kit GenAI overview gives no status label for Speech Recognition and doesn't mention Wear OS. — [ML Kit GenAI overview](https://developers.google.com/ml-kit/genai)

**Wear OS**
- The official route is the system recognizer activity: `RecognizerIntent.ACTION_RECOGNIZE_SPEECH` with `EXTRA_LANGUAGE_MODEL` free-form and `EXTRA_PROMPT`, read back from `EXTRA_RESULTS`. "Voice Actions and Assistant App Actions aren't supported... except for Wear OS apps in China." — [Android: Wear OS voice input](https://developer.android.com/training/wearables/user-input/voice)
- Unverified: whether `createOnDeviceSpeechRecognizer` works on Galaxy Watch (Wear OS 5/6). I found no doc either way, so it needs a device test.

**Cloud STT: prices (official where stated)**

| Service | Price | Source |
|---|---|---|
| OpenAI gpt-4o-transcribe | $2.50 in / $10 out per MTok, ~$0.006/min | [OpenAI pricing](https://developers.openai.com/api/docs/pricing) |
| OpenAI gpt-4o-mini-transcribe | $1.25 / $5 per MTok, ~$0.003/min | [OpenAI pricing](https://developers.openai.com/api/docs/pricing) |
| OpenAI gpt-transcribe (newer) | ~$0.0045/min | [OpenAI pricing](https://developers.openai.com/api/docs/pricing) |
| OpenAI whisper-1 | $0.006/min | [OpenAI pricing](https://developers.openai.com/api/docs/pricing) |
| OpenAI gpt-realtime-whisper / gpt-live-transcribe (streaming) | $0.017/min | [OpenAI pricing](https://developers.openai.com/api/docs/pricing) |
| Cloudflare Workers AI whisper-large-v3-turbo | $0.000513/audio min; `initial_prompt` for context, `vad_filter` | [CF model page](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/) |
| Cloudflare Workers AI Deepgram Nova-3 | $0.0052/min HTTP, $0.0092/min WebSocket; `keyterm` and `keywords` params | [CF model page](https://developers.cloudflare.com/workers-ai/models/nova-3) |
| Deepgram Nova-3 direct | ~$0.0043/min pre-recorded, ~$0.0077/min streaming; keyterm add-on ~$0.0013/min; up to 100 keyterms | third-party, conflicting: [Deepgram pricing](https://deepgram.com/pricing) (not fully retrieved), [Deepgram Nova-2 vs 3](https://deepgram.com/learn/model-comparison-when-to-use-nova-2-vs-nova-3-for-devs), [smallest.ai](https://smallest.ai/blog/deepgram-pricing-plans-cost-what-you-get-in-2026) |
| ElevenLabs Scribe v2 | $0.20/hr (official page; others list $0.22); keyterms +$0.05/hr; batch up to 1,000 keyterms of 50 chars | [ElevenLabs API pricing](https://elevenlabs.io/pricing/api); [ElevenLabs keyterm docs](https://elevenlabs.io/docs/eleven-api/guides/cookbooks/speech-to-text/batch/keyterm-prompting) |
| AssemblyAI streaming | ~$0.15/hr entry model; Pro realtime ~$0.30 to $0.45/hr; keyterms ~$0.04 to $0.05/hr | third-party, conflicting: [AssemblyAI pricing.md](https://www.assemblyai.com/pricing.md), [activepieces](https://www.activepieces.com/blog/assemblyai-pricing-2026-rates-and-add-on-costs) |
| Google Cloud STT (Chirp 3) | not retrieved | gap |

- Cloudflare's Workers AI hosts Nova-3 and Whisper inside the same platform as the app's Worker, so audio can be transcribed without adding a third-party vendor contract. Workers AI is still a processor. — [CF Nova-3](https://developers.cloudflare.com/workers-ai/models/nova-3); [CF Whisper](https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/)

**Accuracy in noise (the only independent noisy-condition table found)**
- Coval, published 10 Nov 2026 (30-day averages to 4 Nov 2026). Method: 284 FLEURS English sentences, degraded with WildASR conditions (clipping; far-field at 4/8/16 m; noise gaps; GSM/μ-law codec). Corpus WER after Whisper normalization. — [Coval: Best STT for noisy audio](https://www.coval.ai/blog/best-speech-to-text-for-noisy-audio/)

| Model | Clean | Clipping | Far-field | Noise gaps |
|---|---|---|---|---|
| AssemblyAI Universal 3.6 Pro | 2.6% | 3.1% | 3.3% | 3.2% |
| Google Gemini 3.5 Transcribe Live | 3.0% | 10.4% | 6.2% | 4.3% |
| Google Chirp 3 | 3.4% | 11.0% | 6.4% | 4.2% |
| ElevenLabs Scribe v2 Realtime | 3.9% | 11.8% | 6.0% | 6.0% |
| OpenAI GPT Realtime Whisper | 4.1% | 15.9% | 9.6% | 5.8% |
| Deepgram Nova 3 | 6.0% | 15.1% | 9.8% | 8.4% |
| Deepgram Flux | 5.3% | 18.4% | 11.3% | 9.2% |

  - Latency to final transcript: AssemblyAI 102 to 113 ms, Nova 3 84 to 95 ms. "Bad audio changes accuracy, not transcription speed." — [Coval](https://www.coval.ai/blog/best-speech-to-text-for-noisy-audio/)
  - Coval names the model "Universal 3.6", while AssemblyAI's own naming has been "Universal-3.5" and "STT-3.7", so the version labels conflict. — [Coval](https://www.coval.ai/blog/best-speech-to-text-for-noisy-audio/); [AssemblyAI benchmarks](https://assemblyai.com/benchmarks)
- Vendor claim: Deepgram reports 13.78% batch WER against 16.33% for the "best competitor, ElevenLabs Scribe" on general production audio, not noise-specific. — [Deepgram benchmarks](https://deepgram.com/authors/call-tracking-metrics)
- Vals.ai VoiceCodeBench measures exact structured values (entities) in workplace speech: gpt-4o-transcribe WAcc 96.0%. — [Vals.ai VoiceCodeBench](https://vals.ai/benchmarks/voice-code-bench)
- Artificial Analysis AA-WER Streaming (June 2026) is general rather than noise-specific. It lists Cartesia, ElevenLabs and Deepgram models as Pareto-optimal. — [Artificial Analysis](https://artificialanalysis.ai/articles/new-streaming-speech-to-text-benchmark-aa-wer-streaming)

**Anthropic API and audio**
- The Claude API features overview lists text, Vision (images), PDF support, Files API and others, but **no audio input or speech-to-text feature** (checked 2026-12-14). — [Claude API features overview](https://platform.claude.com/docs/en/build-with-claude/overview)
- Third-party guides agree: send audio to an STT service first, then the text to Claude. — [iamtypist.dev](https://iamtypist.dev/blog/can-claude-transcribe-audio); [sonix.ai](https://sonix.ai/ai/can-claude-transcribe-audio/). Claude's consumer "voice mode" is an app feature, not an API. — [eWeek](https://www.eweek.com/news/anthropic-claude-voice-mode/)

### Inferences
- A command is typically 2 to 6 seconds of audio. At these prices, cloud STT costs about $0.00004 (Workers AI Whisper) to $0.0006 (OpenAI gpt-4o-transcribe) per command, or about $0.0017 on OpenAI streaming. Cost won't decide between vendors. Privacy, offline support and latency will. Any per-request minimum billing would change this; I didn't verify minimums.
- The Coval clipping column is the closest proxy for a phone mic at a noisy gym (loud music, clanging plates). It is still a proxy: no benchmark used gym audio.
- For an offline-first app that treats health data as sensitive, on-device recognition on the phone (`DictationTranscriber` with contextual strings, Android on-device `SpeechRecognizer` with biasing) is the natural default. Cloud STT can be a Plus or fallback path.
- The Apple custom language model (template phrases over the exercise library) is the most powerful free accuracy lever on iOS, but it needs Swift/native code, because no RN library exposes it (see section 2).

### Gaps
- Google Cloud STT (Chirp 3) price was not retrieved.
- AssemblyAI and Deepgram official price tables were not retrieved in full. Third-party figures conflict, and Deepgram labels some streaming rates promotional.
- No WER figures exist for Apple `DictationTranscriber`/`SpeechTranscriber` or Android on-device recognition in noise. Third-party articles (for example [blakecrosley.com](https://blakecrosley.com/blog/speech-framework-vs-sfspeechrecognizer)) compare them only qualitatively.
- Whether watchOS 26/27 has any public speech-to-text API beyond system dictation: none was found in Apple docs. Confirm in Xcode's SDK headers.
- Whether Android's on-device recognizer honours biasing strings, and whether it runs on Wear OS: unverified.

## 2. Expo / React Native libraries

### Takeaway
`expo-speech-recognition` (jamsch) is actively maintained and version-aligned with Expo SDK 58 (58.2.0, 6 Dec 2026). It has a config plugin, `requiresOnDeviceRecognition`, `contextualStrings`, Android intent options and recording persistence, but it wraps `SFSpeechRecognizer` on iOS, not `SpeechAnalyzer`. Expo itself ships no speech-to-text module (`expo-speech` is text-to-speech). Using `DictationTranscriber` custom language models or the watch apps means native code in the existing `modules/` style.

### Cited Findings
- npm dist-tags for `expo-speech-recognition`: `latest: 58.2.0` (published 2026-12-06), with SDK-specific tags back to `sdk-50`. Peer deps are `expo`, `react` and `react-native` (`*`). — [npm registry](https://registry.npmjs.org/expo-speech-recognition) (queried 2026-12-14)
- CHANGELOG highlights:
  - 58.0.0 aligns the version with Expo SDK 58 and RN 0.88 ("No speech recognition API changes").
  - 58.0.2: "emit a `not-allowed` error when `requiresOnDeviceRecognition` is set but on-device recognition is unavailable for the locale, **instead of silently falling back to network recognition**". This was a privacy bug in earlier versions.
  - 58.1.0 adds a Package.swift for Expo's SwiftPM preview.
  - 58.1.2 fixes start/stop/abort races (iOS `abort()` right after `start()` used to start recognition anyway "with the microphone on"). The library also "no longer writes transcripts, contextual strings... audio file paths... to logcat".
  - 58.2.0 adds `androidAudioFocus`.
  - [CHANGELOG](https://raw.githubusercontent.com/jamsch/expo-speech-recognition/main/CHANGELOG.md)
- README options: `requiresOnDeviceRecognition`, `contextualStrings` ("Short custom phrases that are unique to your app"), `androidIntentOptions` (for example `EXTRA_LANGUAGE_MODEL: "web_search"`, `EXTRA_MASK_OFFENSIVE_WORDS`), `androidRecognitionServicePackage: "com.google.android.as"`, `iosTaskHint` (`unspecified|dictation|search|confirmation`), `recordingOptions.persist` (Android 13+/iOS), `audioSource.uri` for file transcription, and `androidTriggerOfflineModelDownload()` / `getSupportedLocales()`. The config plugin takes `microphonePermission`, `speechRecognitionPermission` and `androidSpeechServicePackages`. — [README](https://raw.githubusercontent.com/jamsch/expo-speech-recognition/main/README.md); [repo](https://github.com/jamsch/expo-speech-recognition)
- The README suggests that with `requiresOnDeviceRecognition` you can call `requestMicrophonePermissionsAsync()` only, skipping the speech-recognition permission. "Android doesn't have a dedicated speech recognition permission." — [README](https://raw.githubusercontent.com/jamsch/expo-speech-recognition/main/README.md)
- The README doesn't mention `SpeechAnalyzer`, `SpeechTranscriber`, `DictationTranscriber` or watchOS. — [README](https://raw.githubusercontent.com/jamsch/expo-speech-recognition/main/README.md) (grep, 2026-12-14)
- Repo stats when fetched: about 701 stars, 47 open issues, 7 open PRs. No GitHub Releases are published; versions ship on npm only. — [repo](https://github.com/jamsch/expo-speech-recognition)
- Expo's llms.txt has no speech-recognition or on-device-LLM entries. It lists `expo-audio` and `expo-speech` (TTS), and points to the Expo Modules API and config plugins for custom native code. — [docs.expo.dev/llms.txt](https://docs.expo.dev/llms.txt)

### Inferences
- Fastest phone path: `expo-speech-recognition` with `requiresOnDeviceRecognition: true`, `contextualStrings` set to the user's exercise names (or a subset: recent and in-template ones) and `iosTaskHint: "dictation"`. On iOS that uses SFSpeechRecognizer's on-device model, which is the same model `DictationTranscriber` uses according to Apple's doc. It doesn't get the custom language model or the `farField` hint.
- Best iOS path: a small Expo module in the existing `modules/` (like `modules/watch-link`) wrapping `SpeechAnalyzer` + `DictationTranscriber` + `AnalysisContext.contextualStrings` + an `SFCustomLanguageModelData` model generated from the exercise library. It is iOS 26+ only. The app's minimum is iOS 17 per memory, so it needs a fallback to the SFSpeechRecognizer path below 26.
- `expo-audio` recording (already a dependency) plus upload to the Worker is the path for any cloud STT. It needs `microphonePermission` and `recordAudioAndroid` turned on in `app.json`.

### Gaps
- No independent review of contextual-string effectiveness in expo-speech-recognition on Android.
- Whether any RN library wraps `SpeechAnalyzer` was not found in this search (none surfaced).

## 3. Parsing transcripts into structured sets

### Takeaway
Grammar plus fuzzy matching handles the common short forms ("bench 80 for 8", "3 sets of 10 at 60 kilos", "warm-up 40 for 12", "RPE 8") offline and instantly. A Claude Haiku 5.5 call with JSON-schema output costs about $0.0001 to $0.0004 per command and handles free-form phrasing, corrections ("no, make that 85") and exercise disambiguation, but needs the network. Apple Foundation Models (on-device AFM 3 Core / Core Advanced with `@Generable` guided generation) and Gemini Nano (ML Kit Prompt API, structured output still experimental) can do the LLM step on-device on newer phones only. A layered design (grammar first, LLM on miss) fits offline-first.

### Cited Findings

**Claude (cloud, already in the stack)**
- Haiku 5.5: $0.10/MTok input, $0.50/MTok output, cache hits $0.01/MTok for prompts up to 100k tokens. Sonnet 5.5: $2 in / $10 out, cache hits $0.10. Claude 4.7+ models use a tokenizer that yields "approximately 30% more tokens for the same text". Tool-use system prompt on Haiku 5.5: 286 tokens (auto). — [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing)
- Structured outputs "constrain Claude's response to a JSON schema that you give, so the output is valid and parseable". — [Claude features overview](https://platform.claude.com/docs/en/build-with-claude/overview)
- The Claude docs list an "Apple Foundation Models" Swift package that "makes Claude available as a language model in Apple's Foundation Models framework". — [Claude features overview](https://platform.claude.com/docs/en/build-with-claude/overview)

**Apple Foundation Models framework (on-device and PCC)**
- Provides `SystemLanguageModel` (on-device), `PrivateCloudComputeLanguageModel`, guided generation via `@Generable`/`@Guide` ("strong guarantees that the model generates instances of your type"), `DynamicGenerationSchema` for runtime-built schemas, and `Tool` calling. — [Apple: Foundation Models](https://developer.apple.com/tutorials/data/documentation/foundationmodels.md)
- Models: AFM 3 Core (3B, 4 to 8K context) and AFM 3 Core Advanced (20B, 8K) run on-device in iOS 27. AFM Cloud (32K) runs on PCC. Core Advanced needs A19 Pro/A20 Pro (iPhone 17 Pro/Pro Max, 18 Pro, Air, Duo). Core needs A17 Pro and later (iPhone 15 Pro and newer, 16 family, 17, 17e). iOS 26 had AFM 2 Core (4K) on the same A17 Pro+ devices. — [Apple: Detecting available AFM](https://developer.apple.com/tutorials/data/documentation/foundationmodels/detecting-available-apple-foundation-models.md)
- watchOS: AFM 3 Cloud (PCC) is reachable "from devices compatible with Apple Intelligence in iOS, iPadOS, macOS, visionOS, and watchOS. In watchOS, the watch needs to be paired with an iPhone that has Apple Intelligence enabled." No on-device AFM model is listed for watchOS. PCC needs the `com.apple.developer.private-cloud-compute` entitlement and has a daily per-user quota (`quotaUsage.isLimitReached`). — [same page](https://developer.apple.com/tutorials/data/documentation/foundationmodels/detecting-available-apple-foundation-models.md)
- In iOS 27, "Apple Intelligence is on by default and can no longer be turned off". On iOS 26 `.appleIntelligenceNotEnabled` can occur. — [same page](https://developer.apple.com/tutorials/data/documentation/foundationmodels/detecting-available-apple-foundation-models.md)

**Gemini Nano via ML Kit GenAI Prompt API (Android)**
- Device lists: Gemini Nano 2 (some Xiaomi/POCO/vivo/realme), Nano 3 (Pixel 9 series, some OPPO), and Nano 4 (Pixel 10/11, Galaxy S25/S26 and Z foldables, OnePlus 13/15, others). Availability "may vary depending on the device's RAM configuration, OS version, and AICore update status". — [ML Kit GenAI overview](https://developers.google.com/ml-kit/genai)
- "Experimental capabilities include prefix and session caching, **structured output**, and function calling." Structured output is not GA. — [ML Kit GenAI overview](https://developers.google.com/ml-kit/genai)
- AICore "may not be fully initialized right after a device is set up", which causes connection errors. — [ML Kit GenAI Speech Recognition](https://developers.google.com/ml-kit/genai/speech-recognition/android)

**Research on ASR error correction for entities (relevant to exercise names and numbers)**
- RECOVER (arXiv 2603.16411, Mar 2026) constrains an LLM to entity-phrase edits over multiple ASR hypotheses and reports "8-46% relative reductions in entity-phrase word error rate" across five datasets. — [arXiv 2603.16411](https://arxiv.org/html/2603.16411v1)
- LLM revision pipeline for named entities using phonetic and semantic context, zero-shot. — [arXiv 2506.10779](https://arxiv.org/html/2506.10779)
- Caution: LLM-based correction brings "high inference latency, limited controllability, and a tendency to hallucinate corrections that diverge from the acoustic evidence". — [arXiv 2405.15216](https://arxiv.org/html/2405.15216v2)
- A developer kept `SpeechTranscriber` and fixed commands by Levenshtein fuzzy matching against the command list. — [Apple Developer Forums 801877](https://developer.apple.com/forums/thread/801877)

### Inferences
- Cost per Haiku 5.5 parse: a system prompt with ~300 exercise names (~3 to 4k tokens with the newer tokenizer) uncached costs about $0.0003 to $0.0004. With a cache hit it is about $0.00004, plus ~100 output tokens (~$0.00005). This is negligible next to Sonnet 5.5 (~20x). Haiku 5.5 is the fit, and the existing `ai.ts` pattern (`output_config.format: json_schema`) carries over, with the model swapped.
- To keep the prompt small and the cache hot, send only candidate exercises (the top-k fuzzy matches from the transcript plus the current workout's exercises), not the whole library. The server never needs the full user library.
- Hallucination risk is high for numbers: a model "correcting" 80 to 85 is a silent data error. The grammar should own numbers wherever it parses them. Use the LLM only for exercise identity and unusual phrasing, and always show a confirm chip before saving.
- Apple Foundation Models works offline but only on iPhone 15 Pro and newer, and it is Swift-only (needs an Expo module). Gemini Nano structured output is experimental and Pixel/Samsung-flagship only. Both are optional accelerators, not a baseline.
- On-device parsing keeps the transcript (which can carry health context) off the server, matching the app's stance.

### Gaps
- No published accuracy numbers for parsing workout utterances with any of these models.
- Haiku 5.5 minimum cacheable prompt length and real latency weren't checked.
- No research found specifically on numeric/digit errors in ASR ("80 for 8" vs "84 8", "fifteen" vs "fifty"). A targeted search returned only entity-focused papers.

## 4. Wispr Flow: API, and what makes it good

### Takeaway
Wispr Flow has an official API, but it is "exclusive access", approved per organization through enterprise@wisprflow.ai. Only unofficial, reverse-engineered SDKs exist otherwise. Its quality comes from a cloud pipeline (ASR then a fine-tuned LLM formatter, under 700 ms end to end) plus context conditioning (app text, names, personal history). That pattern can be reproduced as STT + Haiku with workout context.

### Cited Findings
- "Flow API is only available by exclusive access". Organizations need approval (enterprise@wisprflow.ai). The API offers REST plus WebSocket and a warm-up endpoint; the browser MediaRecorder records `.webm`. — [Wispr Flow API docs](https://api-docs.wisprflow.ai/); [quickstart](https://api-docs.wisprflow.ai/quickstart)
- Unofficial SDKs: a Python one reverse-engineers the desktop client and needs it installed and logged in; a TypeScript one says it is "not affiliated with Wispr Inc." — [wisprflow-sdk](https://github.com/ThisisShashwat/wisprflow-sdk); [pkgstats](https://www.pkgstats.com/pkg:wispr-flow-sdk-unofficial)
- Wispr's CTO post: users expect "full transcription and LLM formatting/interpretation... within 700ms of when they stop speaking", budgeted as ASR <200 ms, LLM <200 ms and networking ≤200 ms. They are building "context-conditioned ASR" (speaker, surrounding context, individual history), with most personalization data on-device for privacy and latency. — [Wispr: Technical challenges behind Flow](https://wisprflow.ai/research/technical-challenges)
- Flow runs fine-tuned Llama models on Baseten, targets p99 latency, and needs "100+ tokens in under 250 milliseconds". — [Baseten case study](https://baseten.co/customers/wispr-flow)
- Wispr says Flow transcribes in the cloud, and its "context awareness" setting reads limited text from the current app to get names right. — [Wispr: speech-to-text explainer](https://wisprflow.ai/dictation-blogs/speech-to-text-how-it-works)
- Conflict: a blog claims a hybrid on-device distilled Whisper and a public WebSocket API. This contradicts Wispr's own statements, so treat it as unreliable. — [zackproser.com](https://zackproser.com/blog/wisprflow-for-developers-ai)

### Inferences
- Reproducible pieces for this app: (1) context biasing at the STT stage (contextual strings or keyterms from the current workout, recent exercises and custom exercises); (2) a fast LLM "interpretation" pass with schema output that sees the same context (current exercise, last set's weight and reps, the unit setting); (3) a latency budget under 1 s; (4) personalization kept on-device (the user's exercise list lives in SQLite already).
- Embedding Flow itself is not practical: gated API, a cloud processor for health-adjacent audio, and no mobile SDK.

### Gaps
- Wispr API pricing and mobile support weren't visible publicly.

## 5. Privacy and store rules

### Takeaway
iOS needs `NSMicrophoneUsageDescription`, plus `NSSpeechRecognitionUsageDescription` when using Apple's (possibly server-based) recognizer. On-device-only use can skip the speech permission according to the library docs. Apple says not to send health data to its network recognizer. Audio or transcripts sent to a third-party STT must be declared in the privacy label if retained beyond real-time servicing, and third-party SDK collection counts. An "on-device only" claim must be enforced in code: expo-speech-recognition fell back to network silently before 58.0.2.

### Cited Findings
- The expo-speech-recognition config plugin sets `microphonePermission` and `speechRecognitionPermission` (the iOS Info.plist strings). With `requiresOnDeviceRecognition` you can request only microphone permission. — [README](https://raw.githubusercontent.com/jamsch/expo-speech-recognition/main/README.md)
- The library emitted no error and fell back to network recognition when on-device recognition was unavailable before 58.0.2; that version fixed it. — [CHANGELOG](https://raw.githubusercontent.com/jamsch/expo-speech-recognition/main/CHANGELOG.md)
- Apple: "Do not perform speech recognition on private or sensitive information... Don't send passwords, health or financial data, and other sensitive speech for recognition." Server recognition is rate-limited per device and per app. — [Apple: SFSpeechRecognizer](https://developer.apple.com/tutorials/data/documentation/speech/sfspeechrecognizer.md)
- App privacy labels: disclose data collected by "third-party SDKs, or other external vendors". "Collect" means transmitting off-device in a way that lets you or partners access it "for a period longer than what is necessary to service the transmitted request in real time". — [Apple: App privacy details](https://developer.apple.com/support/app-privacy-on-the-app-store)
- Apple's Private Cloud Compute (AFM Cloud) needs a dedicated entitlement and has a per-user daily quota. — [Apple: Detecting available AFM](https://developer.apple.com/tutorials/data/documentation/foundationmodels/detecting-available-apple-foundation-models.md)
- The current app config disables microphone permission (`app.json`, `expo-audio` plugin: `microphonePermission: false`, `recordAudioAndroid: false`). This is a repository fact, not a web source.

### Inferences
- If audio or transcripts go to the Worker, then to an STT vendor and Anthropic, and nothing is retained, the label impact may be "not collected". If anything is logged or stored, "Audio Data" and/or "Other User Content" must be declared. Vendor retention defaults (OpenAI, Deepgram, Anthropic) need checking and zero-retention settings where offered.
- Workouts plus voice may count as health-adjacent. Apple's own guidance argues for on-device recognition as the default and cloud as an explicit opt-in (for example in Plus).
- Android has no separate speech permission; `RECORD_AUDIO` is required. The Play Data safety form would need "Audio" if sent off-device. I did not verify the Play wording.

### Gaps
- I did not fetch App Review Guideline text on microphone use or Google Play's Data safety rules for audio.
- Vendor data-retention terms (OpenAI, Deepgram, AssemblyAI, ElevenLabs, Cloudflare Workers AI) were not checked.

## 6. Research on gym or noisy environments and numeric dictation

### Takeaway
No study of speech recognition in gyms was found. The nearest evidence is Coval's degraded-audio benchmark: clipping hurts most, with WER rising from 3 to 6% clean to 10 to 18% for most models, while AssemblyAI Universal 3.x stays near 3%. Apple's `farField` hint and contextual biasing are the platform levers. Numeric dictation accuracy specifically is under-studied publicly.

### Cited Findings
- "Clipping does the most damage, and the phone codec barely registers." Clipping WER: Deepgram Nova 3 15.1%, OpenAI GPT Realtime Whisper 15.9%, Scribe v2 RT 11.8%, Chirp 3 11.0%, AssemblyAI U3.6 Pro 3.1%. — [Coval](https://www.coval.ai/blog/best-speech-to-text-for-noisy-audio/)
- Clean-speech headline scores don't predict noisy performance (secondary analysis). — [Sacra](https://sacra.com/chat/h/afbca03a-70f0-4c6b-9e50-3236b7a211eb/)
- AssemblyAI's own benchmark page has a "Noisy Speech" category including GPT-4o Transcribe and Scribe v2 (vendor data; columns couldn't be reliably extracted). — [AssemblyAI benchmarks](https://assemblyai.com/benchmarks)
- `DictationTranscriber.ContentHint.farField` "improve[s] accuracy of distant speech". This is relevant to a phone on a bench or a watch on the wrist. — [Apple: DictationTranscriber](https://developer.apple.com/tutorials/data/documentation/speech/dictationtranscriber.md)
- Entity-focused LLM correction reduces entity WER 8 to 46% relative. — [arXiv 2603.16411](https://arxiv.org/html/2603.16411v1)

### Inferences
- In a gym the user speaks close to the phone or watch mic, so SNR is likely better than the far-field test sets. Music with lyrics is the worst case, since it adds competing speech. This is untested.
- Short commands with constrained grammar (numbers, a closed exercise list) are much easier than open dictation. Biasing and post-match against the exercise list should recover most exercise-name errors. Numbers ("fifteen"/"fifty", "eighty for eight") need a confirm UI and plausibility checks against the last logged set (for example flag a weight more than 30% off the previous set).
- The Apple Watch mic is far from the mouth when the wrist is down, and watchOS has no developer STT API. The realistic watch designs are (a) the system dictation sheet via `TextField`, with the text parsed in Swift `Core/` by the same grammar ported from TS (like `Logic.kt`/`Logic.swift`), or (b) record audio on the watch and send it to the phone over WatchConnectivity for recognition. Wear OS can use `ACTION_RECOGNIZE_SPEECH` and the same ported grammar in `Logic.kt`. The `fixtures/watch-sync/logic-cases.json` pattern suits shared parser test cases.

### Gaps
- No gym-specific or music-overlay ASR benchmark exists.
- No public numeric-entity ASR benchmark was found (beyond Vals.ai's entity WAcc for gpt-4o-transcribe at 96.0%: [Vals.ai](https://vals.ai/benchmarks/voice-code-bench)).
- On-device (Apple and Android) recognizers are not in any independent noisy benchmark found.
