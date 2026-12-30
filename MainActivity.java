package com.kevillyn.backroomsterror;

import android.app.Activity;
import android.app.ActivityManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.webkit.PrerenderException;
import androidx.webkit.PrerenderOperationCallback;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.util.concurrent.Executor;

/** A small native shell for the already-published BACKROOMS TERROR web game. */
public final class MainActivity extends Activity {
    private static final String TAG = "BackroomsWebView";
    private static final String GAME_URL = "https://back-rooms-terror.onrender.com/";
    private static final String GAME_HOST = "back-rooms-terror.onrender.com";

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private FrameLayout root;
    private LinearLayout loadingOverlay;
    private TextView statusText;
    private ProgressBar progressBar;
    private Button retryButton;
    private WebView webView;
    private boolean pageCommitted;
    private boolean pageLoadError;
    private boolean activityDestroyed;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().setStatusBarColor(Color.rgb(17, 17, 13));
        getWindow().setNavigationBarColor(Color.rgb(17, 17, 13));

        buildShell();
        ((BackroomsApplication) getApplication()).whenWebViewReady(this::createWebView);
    }

    private void buildShell() {
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(17, 17, 13));
        setContentView(root);

        loadingOverlay = new LinearLayout(this);
        loadingOverlay.setOrientation(LinearLayout.VERTICAL);
        loadingOverlay.setGravity(Gravity.CENTER);
        loadingOverlay.setPadding(dp(28), dp(24), dp(28), dp(24));
        loadingOverlay.setBackgroundColor(Color.rgb(17, 17, 13));

        TextView title = new TextView(this);
        title.setText("BACKROOMS TERROR");
        title.setTextColor(Color.rgb(229, 200, 75));
        title.setTextSize(20);
        title.setGravity(Gravity.CENTER);
        title.setLetterSpacing(0.08f);
        loadingOverlay.addView(title, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        progressBar = new ProgressBar(this);
        LinearLayout.LayoutParams progressParams = new LinearLayout.LayoutParams(dp(42), dp(42));
        progressParams.topMargin = dp(24);
        loadingOverlay.addView(progressBar, progressParams);

        statusText = new TextView(this);
        statusText.setText("Preparando o jogo…");
        statusText.setTextColor(Color.rgb(208, 208, 198));
        statusText.setTextSize(15);
        statusText.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams statusParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        statusParams.topMargin = dp(16);
        loadingOverlay.addView(statusText, statusParams);

        retryButton = new Button(this);
        retryButton.setText("Tentar novamente");
        retryButton.setVisibility(View.GONE);
        retryButton.setOnClickListener(view -> retryLoading());
        LinearLayout.LayoutParams retryParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        retryParams.topMargin = dp(12);
        loadingOverlay.addView(retryButton, retryParams);

        root.addView(loadingOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
    }

    private void createWebView() {
        if (activityDestroyed || webView != null) {
            return;
        }

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(17, 17, 13));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setWebChromeClient(new WebChromeClient());

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadsImagesAutomatically(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setSupportZoom(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleNavigation(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNavigation(Uri.parse(url));
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                pageCommitted = true;
                if (!pageLoadError) {
                    hideLoadingOverlay();
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!pageCommitted && !pageLoadError) {
                    pageCommitted = true;
                    hideLoadingOverlay();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    String description = error != null ? error.getDescription().toString() : "Falha de conexão";
                    showError("Não foi possível carregar o jogo. " + description);
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request,
                                            android.webkit.WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 400) {
                    showError("O site respondeu com erro HTTP " + response.getStatusCode() + ".");
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                Log.w(TAG, "WebView renderer ended; recovering the wrapper view");
                if (view == webView) {
                    releaseWebView(view);
                    webView = null;
                }
                showError("A renderização do jogo foi interrompida. Toque para recarregar.");
                return true;
            }
        });

        root.addView(webView, 0, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        loadGame();
    }

    private boolean handleNavigation(Uri uri) {
        String scheme = uri.getScheme();
        String host = uri.getHost();
        if ("https".equalsIgnoreCase(scheme) && GAME_HOST.equalsIgnoreCase(host)) {
            return false;
        }

        if ("http".equalsIgnoreCase(scheme) || "https".equalsIgnoreCase(scheme)
                || "mailto".equalsIgnoreCase(scheme) || "tel".equalsIgnoreCase(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (ActivityNotFoundException error) {
                Log.w(TAG, "No app is available to open external link", error);
            }
        }
        return true;
    }

    private void loadGame() {
        if (webView == null || activityDestroyed) {
            return;
        }
        pageCommitted = false;
        pageLoadError = false;
        showLoading("Carregando o jogo…");

        // A full-game prerender can use substantial memory. Skip it on Android
        // low-RAM devices and otherwise use it only if the installed WebView supports it.
        ActivityManager activityManager = (ActivityManager) getSystemService(ACTIVITY_SERVICE);
        boolean lowRamDevice = activityManager != null && activityManager.isLowRamDevice();
        if (!lowRamDevice && WebViewFeature.isFeatureSupported(WebViewFeature.PRERENDER_WITH_URL)) {
            Executor mainExecutor = command -> mainHandler.post(command);
            try {
                WebViewCompat.prerenderUrlAsync(
                        webView,
                        GAME_URL,
                        null,
                        mainExecutor,
                        new PrerenderOperationCallback() {
                            @Override
                            public void onPrerenderActivated() {
                                Log.d(TAG, "Initial game page prerender activated");
                            }

                            @Override
                            public void onError(PrerenderException error) {
                                Log.d(TAG, "Prerender unavailable; regular navigation continues", error);
                            }
                        }
                );
            } catch (RuntimeException error) {
                Log.d(TAG, "Prerender could not start; regular navigation continues", error);
            }
        }

        // Keep the default HTTP cache policy: respect server freshness, use valid
        // cached assets, and do not clear the shared WebView cache on each launch.
        webView.loadUrl(GAME_URL);
    }

    private void retryLoading() {
        if (webView == null) {
            createWebView();
        } else {
            loadGame();
        }
    }

    private void showLoading(String message) {
        if (loadingOverlay == null) {
            return;
        }
        statusText.setText(message);
        progressBar.setVisibility(View.VISIBLE);
        retryButton.setVisibility(View.GONE);
        loadingOverlay.setVisibility(View.VISIBLE);
    }

    private void showError(String message) {
        if (loadingOverlay == null || activityDestroyed) {
            return;
        }
        pageLoadError = true;
        statusText.setText(message);
        progressBar.setVisibility(View.GONE);
        retryButton.setVisibility(View.VISIBLE);
        loadingOverlay.setVisibility(View.VISIBLE);
    }

    private void hideLoadingOverlay() {
        if (loadingOverlay != null) {
            loadingOverlay.setVisibility(View.GONE);
        }
    }

    private void releaseWebView(WebView view) {
        if (view == null) {
            return;
        }
        view.stopLoading();
        view.setWebChromeClient(null);
        view.setWebViewClient(null);
        ViewGroup parent = (ViewGroup) view.getParent();
        if (parent != null) {
            parent.removeView(view);
        }
        view.removeAllViews();
        view.destroy();
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        activityDestroyed = true;
        if (webView != null) {
            releaseWebView(webView);
            webView = null;
        }
        super.onDestroy();
    }
}
