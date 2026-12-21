package ai.mirai.app;

import android.accessibilityservice.AccessibilityService;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * MIRAI Pilot (Android): lets the MIRAI WebView click visible UI elements BY NAME,
 * the same pattern as desktop UI-Automation Pilot. Acts only when the WebView
 * bridge explicitly calls {@link #clickByName(String)} from the MIRAI app origin.
 */
public class MiraiPilotService extends AccessibilityService {

  private static MiraiPilotService instance;

  public static MiraiPilotService getInstance() {
    return instance;
  }

  @Override
  protected void onServiceConnected() {
    instance = this;
  }

  @Override
  public void onUnbind(android.content.Intent intent) {
    if (instance == this) instance = null;
    return super.onUnbind(intent);
  }

  @Override
  public void onAccessibilityEvent(AccessibilityEvent event) {
    // Passive: Pilot acts only on explicit bridge calls, never on events alone.
  }

  @Override
  public void onInterrupt() {
  }

  /** Visible text labels (text or contentDescription) in the active window. */
  public List<String> visibleLabels(int limit) {
    Set<String> labels = new LinkedHashSet<>();
    AccessibilityNodeInfo root = getRootInActiveWindow();
    if (root == null) return new ArrayList<>(labels);
    collectLabels(root, labels, limit);
    root.recycle();
    return new ArrayList<>(labels);
  }

  private void collectLabels(AccessibilityNodeInfo node, Set<String> out, int limit) {
    if (node == null || out.size() >= limit) return;
    CharSequence text = node.getText();
    if (text != null && text.toString().trim().length() > 0) out.add(text.toString().trim());
    CharSequence desc = node.getContentDescription();
    if (desc != null && desc.toString().trim().length() > 0) out.add(desc.toString().trim());
    for (int i = 0; i < node.getChildCount(); i++) {
      AccessibilityNodeInfo child = node.getChild(i);
      if (child != null) {
        collectLabels(child, out, limit);
        child.recycle();
      }
    }
  }

  /** Click the first visible element whose label matches (exact, then contains). Returns result string. */
  public String clickByName(String target) {
    if (target == null || target.trim().isEmpty()) return "error:empty-target";
    AccessibilityNodeInfo root = getRootInActiveWindow();
    if (root == null) return "error:no-window";
    AccessibilityNodeInfo exact = find(root, target.trim(), true);
    AccessibilityNodeInfo hit = exact != null ? exact : find(root, target.trim(), false);
    if (hit == null) {
      root.recycle();
      return "not-found";
    }
    AccessibilityNodeInfo clickable = hit;
    while (clickable != null && !clickable.isClickable()) {
      clickable = clickable.getParent();
    }
    boolean ok = false;
    if (clickable != null) {
      ok = clickable.performAction(AccessibilityNodeInfo.ACTION_CLICK);
      clickable.recycle();
    }
    hit.recycle();
    root.recycle();
    return ok ? "clicked" : "not-clickable";
  }

  private AccessibilityNodeInfo find(AccessibilityNodeInfo node, String target, boolean exact) {
    if (node == null) return null;
    CharSequence text = node.getText();
    CharSequence desc = node.getContentDescription();
    boolean match =
        (text != null && matches(text.toString(), target, exact))
            || (desc != null && matches(desc.toString(), target, exact));
    if (match) return AccessibilityNodeInfo.obtain(node);
    for (int i = 0; i < node.getChildCount(); i++) {
      AccessibilityNodeInfo child = node.getChild(i);
      if (child != null) {
        AccessibilityNodeInfo found = find(child, target, exact);
        child.recycle();
        if (found != null) return found;
      }
    }
    return null;
  }

  private boolean matches(String label, String target, boolean exact) {
    String l = label.trim().toLowerCase();
    String t = target.trim().toLowerCase();
    return exact ? l.equals(t) : l.contains(t);
  }
}
