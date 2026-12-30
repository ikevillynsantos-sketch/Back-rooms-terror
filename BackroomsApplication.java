package com.kevillyn.backroomsterror;

import android.app.Application;
import android.util.Log;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewOutcomeReceiver;
import androidx.webkit.WebViewStartUpConfig;
import androidx.webkit.WebViewStartUpResult;
import androidx.webkit.WebViewStartupException;

import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Starts eligible WebView initialization work away from the UI thread. */
public final class BackroomsApplication extends Application {
    private static final String TAG = "BackroomsWebView";

    private final List<Runnable> readyCallbacks = new ArrayList<>();
    private boolean startupFinished;

    @Override
    public void onCreate() {
        super.onCreate();

        ExecutorService startupExecutor = Executors.newSingleThreadExecutor(runnable -> {
            Thread thread = new Thread(runnable, "webview-startup");
            thread.setPriority(Thread.NORM_PRIORITY - 1);
            return thread;
        });

        WebViewStartUpConfig config = new WebViewStartUpConfig.Builder(startupExecutor).build();
        try {
            WebViewCompat.startUpWebView(
                    getApplicationContext(),
                    config,
                    new WebViewOutcomeReceiver<WebViewStartUpResult, WebViewStartupException>() {
                        @Override
                        public void onResult(WebViewStartUpResult result) {
                            startupExecutor.shutdown();
                            completeStartup();
                        }

                        @Override
                        public void onError(WebViewStartupException error) {
                            startupExecutor.shutdown();
                            Log.w(TAG, "Async WebView startup did not complete; continuing with normal startup", error);
                            completeStartup();
                        }
                    }
            );
        } catch (RuntimeException error) {
            startupExecutor.shutdown();
            Log.w(TAG, "Async WebView startup is unavailable; continuing with normal startup", error);
            completeStartup();
        }
    }

    /** Runs on the main thread after async startup, or after its fallback is selected. */
    public void whenWebViewReady(Runnable callback) {
        if (startupFinished) {
            callback.run();
        } else {
            readyCallbacks.add(callback);
        }
    }

    private void completeStartup() {
        startupFinished = true;
        List<Runnable> callbacks = new ArrayList<>(readyCallbacks);
        readyCallbacks.clear();
        for (Runnable callback : callbacks) {
            callback.run();
        }
    }
}
