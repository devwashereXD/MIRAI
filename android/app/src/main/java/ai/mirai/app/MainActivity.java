package ai.mirai.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import androidx.core.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;

import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;

import java.util.ArrayList;
import java.util.List;

public class MainActivity extends Activity {
  private static final int REQ_PERMS = 1001;
  private static final String APP_ASSET_HOST = "appassets.androidplatform.net";
  private static final String TEAM_APP_HOST = "mirai-team.atlas-lead-console.workers.dev";
  private WebView web;

  private boolean isMiraiAppOrigin(Uri uri) {
    String expectedHost = BuildConfig.MIRAI_TEAM_APP ? TEAM_APP_HOST : APP_ASSET_HOST;
    return uri != null
        && "https".equalsIgnoreCase(uri.getScheme())
        && expectedHost.equalsIgnoreCase(uri.getHost())
        && (uri.getPort() == -1 || uri.getPort() == 443);
  }

  private void requestRuntimePermissions() {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
    List<String> needed = new ArrayList<>();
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
    // MiraiPilot bridge: origin-checked, click-by-name via AccessibilityService.
    web.addJavascriptInterface(new Object() {
      @JavascriptInterface
      public String clickByName(String target) {
        if (!isMiraiAppOrigin(Uri.parse(web.getUrl() == null ? "" : web.getUrl()))) return "error:bad-origin";
        MiraiPilotService svc = MiraiPilotService.getInstance();
        if (svc == null) return "error:service-off";
        return svc.clickByName(target);
      }

      @JavascriptInterface
      public String visibleLabels() {
        if (!isMiraiAppOrigin(Uri.parse(web.getUrl() == null ? "" : web.getUrl()))) return "[]";
        MiraiPilotService svc = MiraiPilotService.getInstance();
        if (svc == null) return "[]";
        StringBuilder sb = new StringBuilder("[");
        boolean first = true;
        for (String label : svc.visibleLabels(60)) {
          if (!first) sb.append(",");
          first = false;
          sb.append("\"").append(label.replace("\\", "\\\\").replace("\"", "\\\"")).append("\"");
        }
        return sb.append("]").toString();
      }
    }, "MiraiPilot");
    WebSettings settings = web.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setGeolocationEnabled(true);
    settings.setMediaPlaybackRequiresUserGesture(false);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setLoadWithOverviewMode(true);
    settings.setUseWideViewPort(true);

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
        runOnUiThread(request::deny);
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

    // Android 15+ (targetSdk 35+) enforces edge-to-edge. Keep the WebView out from
    // under the status bar and the gesture navigation bar.
    WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
    ViewCompat.setOnApplyWindowInsetsListener(web, (v, insets) -> {
      Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars());
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return insets;
    });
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
    if (web != null) {
      web.destroy();
      web = null;
    }
    super.onDestroy();
  }
}


