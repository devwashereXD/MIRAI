package ai.mirai.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class MainActivity extends Activity {
  private static final int REQ_PERMS = 1001;
  private static final String APP_ASSET_HOST = "appassets.androidplatform.net";
  private static final String TEAM_APP_HOST = "mirai-team.atlas-lead-console.workers.dev";
  private final Handler mainHandler = new Handler(Looper.getMainLooper());
  private WebView web;
  private SpeechRecognizer speechRecognizer;
  private boolean speechActive;
  private final Runnable speechTimeout = () -> {
    if (!speechActive) return;
    speechActive = false;
    if (speechRecognizer != null) speechRecognizer.cancel();
    dispatchVoiceState("error", "Voice input timed out. Tap the microphone to try again.");
    releaseSpeechRecognizer();
  };

  private void dispatchVoiceState(String state, String message) {
    if (web == null) return;
    String detail = "{state:" + JSONObject.quote(state) + ",message:" + JSONObject.quote(message) + "}";
    String script = "window.dispatchEvent(new CustomEvent('mirai-android-voice-state',{detail:" + detail + "}));";
    web.post(() -> web.evaluateJavascript(script, null));
  }

  private void dispatchTranscript(String transcript) {
    if (web == null) return;
    String script = "window.dispatchEvent(new CustomEvent('mirai-android-transcript',{detail:" + JSONObject.quote(transcript) + "}));";
    web.post(() -> web.evaluateJavascript(script, null));
  }

  private void startVoiceRecognitionOnUiThread() {
    if (speechActive) return;
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
        && checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      dispatchVoiceState("error", "Microphone permission is needed before voice input can start.");
      return;
    }
    if (!SpeechRecognizer.isRecognitionAvailable(this)) {
      dispatchVoiceState("error", "Voice recognition is not available on this device.");
      return;
    }

    releaseSpeechRecognizer();
    speechRecognizer = SpeechRecognizer.createSpeechRecognizer(this);
    speechRecognizer.setRecognitionListener(new RecognitionListener() {
      @Override public void onReadyForSpeech(Bundle params) {
        dispatchVoiceState("recording", "Listening.");
      }

      @Override public void onBeginningOfSpeech() { }
      @Override public void onRmsChanged(float rmsdB) { }
      @Override public void onBufferReceived(byte[] buffer) { }

      @Override public void onEndOfSpeech() {
        dispatchVoiceState("processing", "Preparing your transcription.");
      }

      @Override public void onError(int error) {
        if (!speechActive) return;
        speechActive = false;
        mainHandler.removeCallbacks(speechTimeout);
        String message = error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS
            ? "Microphone permission is needed before voice input can start."
            : "Voice input did not finish. Tap the microphone to try again.";
        dispatchVoiceState("error", message);
        releaseSpeechRecognizer();
      }

      @Override public void onResults(Bundle results) {
        if (!speechActive) return;
        speechActive = false;
        mainHandler.removeCallbacks(speechTimeout);
        ArrayList<String> matches = results == null
            ? null
            : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        String transcript = matches == null || matches.isEmpty() ? "" : matches.get(0).trim();
        if (transcript.isEmpty()) {
          dispatchVoiceState("error", "No speech was recognized. Tap the microphone to try again.");
        } else {
          dispatchTranscript(transcript);
          dispatchVoiceState("transcribed", "Transcription ready to edit.");
        }
        releaseSpeechRecognizer();
      }

      @Override public void onPartialResults(Bundle partialResults) { }
      @Override public void onEvent(int eventType, Bundle params) { }
    });

    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US");
    intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
    speechActive = true;
    dispatchVoiceState("ready", "Microphone ready.");
    try {
      speechRecognizer.startListening(intent);
      mainHandler.postDelayed(speechTimeout, 30_000);
    } catch (RuntimeException error) {
      speechActive = false;
      dispatchVoiceState("error", "Voice input could not start. Tap the microphone to try again.");
      releaseSpeechRecognizer();
    }
  }

  private void stopVoiceRecognitionOnUiThread() {
    if (!speechActive || speechRecognizer == null) return;
    try {
      speechRecognizer.stopListening();
      dispatchVoiceState("processing", "Preparing your transcription.");
    } catch (RuntimeException error) {
      speechActive = false;
      mainHandler.removeCallbacks(speechTimeout);
      dispatchVoiceState("error", "Voice input could not stop cleanly. Tap the microphone to try again.");
      releaseSpeechRecognizer();
    }
  }

  private void releaseSpeechRecognizer() {
    mainHandler.removeCallbacks(speechTimeout);
    if (speechRecognizer != null) {
      speechRecognizer.destroy();
      speechRecognizer = null;
    }
  }

  private boolean isMiraiAppOrigin(Uri uri) {
    String expectedHost = BuildConfig.MIRAI_TEAM_APP ? TEAM_APP_HOST : APP_ASSET_HOST;
    return uri != null
        && "https".equalsIgnoreCase(uri.getScheme())
        && expectedHost.equalsIgnoreCase(uri.getHost())
        && (uri.getPort() == -1 || uri.getPort() == 443);
  }

  private String getMiraiAppOrigin() {
    return "https://" + (BuildConfig.MIRAI_TEAM_APP ? TEAM_APP_HOST : APP_ASSET_HOST);
  }

  private void requestRuntimePermissions() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
    List<String> needed = new ArrayList<>();
    if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      needed.add(Manifest.permission.RECORD_AUDIO);
    }
    if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
      needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
    }
    if (Build.VERSION.SDK_INT >= 33
        && checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) {
      needed.add("android.permission.POST_NOTIFICATIONS");
    }
    if (!needed.isEmpty()) {
      requestPermissions(needed.toArray(new String[0]), REQ_PERMS);
    }
  }

  @SuppressLint("SetJavaScriptEnabled")
  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    requestRuntimePermissions();

    final WebViewAssetLoader assetLoader = new WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
        .build();

    web = new WebView(this);
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setGeolocationEnabled(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setLoadWithOverviewMode(true);
    settings.setUseWideViewPort(true);
    if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
      Set<String> bridgeOrigins = new HashSet<>(Collections.singletonList(
          getMiraiAppOrigin()));
      WebViewCompat.addWebMessageListener(web, "MiraiAndroid", bridgeOrigins,
          (view, message, sourceOrigin, isMainFrame, replyProxy) -> {
            if (!isMainFrame || !isMiraiAppOrigin(sourceOrigin) || message == null) return;
            String command = message.getData();
            if ("startVoiceRecognition".equals(command)) {
              startVoiceRecognitionOnUiThread();
            } else if ("stopVoiceRecognition".equals(command)) {
              stopVoiceRecognitionOnUiThread();
            }
          });
    }

    web.setWebViewClient(new WebViewClientCompat() {
      @Override
      public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        Uri uri = request.getUrl();
        if (!request.isForMainFrame() || isMiraiAppOrigin(uri)) return false;
        if ("https".equalsIgnoreCase(uri.getScheme())) {
          try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
          } catch (Exception ignored) {
            // Keep navigation inside MIRAI if no external browser can handle the link.
          }
        }
        return true;
      }

      @Override
      public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        return assetLoader.shouldInterceptRequest(request.getUrl());
      }
    });

    web.setWebChromeClient(new WebChromeClient() {
      @Override
      public void onPermissionRequest(final PermissionRequest request) {
        runOnUiThread(() -> {
          String[] resources = request.getResources();
          boolean microphoneGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.M
              || checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED;
          boolean audioOnly = resources.length == 1
              && PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]);
          if (isMiraiAppOrigin(request.getOrigin()) && microphoneGranted && audioOnly) {
            request.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
          } else {
            request.deny();
          }
        });
      }

      @Override
      public void onGeolocationPermissionsShowPrompt(
          String origin, GeolocationPermissions.Callback callback) {
        boolean locationGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.M
            || (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED);
        callback.invoke(origin, isMiraiAppOrigin(Uri.parse(origin)) && locationGranted, false);
      }
    });

    String startUrl = BuildConfig.MIRAI_TEAM_APP
        ? "https://" + TEAM_APP_HOST + "/app"
        : "https://" + APP_ASSET_HOST + "/assets/public/index.html";
    web.loadUrl(startUrl);
    setContentView(web);
  }

  @Override
  public void onBackPressed() {
    if (web != null && web.canGoBack()) {
      web.goBack();
    } else {
      super.onBackPressed();
    }
  }

  @Override
  protected void onDestroy() {
    speechActive = false;
    releaseSpeechRecognizer();
    if (web != null) {
      web.destroy();
      web = null;
    }
    super.onDestroy();
  }
}
