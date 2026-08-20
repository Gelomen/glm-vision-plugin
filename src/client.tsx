

function Chevron() {
  return e("svg", {
    width: "14", height: "14", viewBox: "0 0 14 14", fill: "none",
    "aria-hidden": "true"
  }, e("path", {
    d: "M3.5 5.25L7 8.75L10.5 5.25",
    stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round"
  }));
}

function GlmVisionCard(props: any) {
  const { t } = props;
  const state = props.useGlmVisionCard((s: any) => s);
  const [open, setOpen] = React.useState(false);
  if (!state.available) return null;
  const blocked = !state.dirty || state.invalid || state.saving;
  return e(
    "li",
    { className: open ? "YyYd_a_card YyYd_a_cardOpen" : "YyYd_a_card" },
    e("button", {
      type: "button",
      className: "YyYd_a_header",
      "aria-expanded": open,
      "aria-label": t(open ? "collapse" : "expand") + ": " + t("glmVisionTitle"),
      onClick: () => setOpen(!open)
    },
      e("span", { className: "YyYd_a_headText" },
        e("span", { className: "YyYd_a_name" }, t("glmVisionTitle")),
        e("span", { className: "YyYd_a_description" }, t("glmVisionDescription"))),
      state.dirty ? e("span", { className: "YyYd_a_pending" }, t("unsaved")) : null,
      e(Chevron, { className: open ? "YyYd_a_chevron YyYd_a_chevronOpen" : "YyYd_a_chevron" })
    ),
    open ? e("div", { className: "YyYd_a_body" },
      !state.writable ? e("p", { className: "YyYd_a_readOnly", role: "status" }, t("readOnly")) : null,
      e(SecretField, {
        id: "glv-card-api-key",
        label: t("glmVisionApiKey"),
        hint: t("glmVisionApiKeyHint"),
        placeholder: "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022",
        disabled: !state.apiKeyWritable,
        text: state.apiKey.text,
        stateLabel: state.apiKeyConfigured ? t("glmVisionApiKeySet") : t("glmVisionApiKeyUnset"),
        onEdit: (text: string) => props.edit("apiKey", text)
      }),
      e(ValueField, {
        id: "glv-card-base-url",
        label: t("glmVisionBaseUrl"),
        hint: t("glmVisionBaseUrlHint"),
        overriddenLabel: t("overridden"),
        resetLabel: t("reset"),
        invalidLabel: t("invalid"),
        numeric: false,
        disabled: !state.writable,
        ...state.baseURL,
        onEdit: (text: string) => props.edit("baseURL", text),
        onReset: () => props.resetField("baseURL")
      }),
      e(ValueField, {
        id: "glv-card-model",
        label: t("glmVisionModel"),
        hint: t("glmVisionModelHint"),
        overriddenLabel: t("overridden"),
        resetLabel: t("reset"),
        invalidLabel: t("invalid"),
        numeric: false,
        disabled: !state.writable,
        ...state.model,
        onEdit: (text: string) => props.edit("model", text),
        onReset: () => props.resetField("model")
      }),
      e(ValueField, {
        id: "glv-card-temperature",
        label: t("glmVisionTemperature"),
        hint: t("glmVisionTemperatureHint"),
        overriddenLabel: t("overridden"),
        resetLabel: t("reset"),
        invalidLabel: t("invalidNumber"),
        numeric: true,
        disabled: !state.writable,
        ...state.temperature,
        onEdit: (text: string) => props.edit("temperature", text),
        onReset: () => props.resetField("temperature")
      }),
      e(SwitchField, {
        id: "glv-card-route-pasted",
        label: t("glmVisionRoutePasted"),
        checkedLabel: t("on"),
        uncheckedLabel: t("off"),
        hint: t("glmVisionRoutePastedHint"),
        overriddenLabel: t("overridden"),
        resetLabel: t("reset"),
        disabled: !state.writable,
        ...state.routePastedImages,
        onEdit: (text: string) => props.edit("routePastedImages", text),
        onReset: () => props.resetField("routePastedImages")
      }),
      e("div", { className: "YyYd_a_footer" },
        state.failed ? e("p", { className: "YyYd_a_failed", role: "status" }, t("saveFailed")) : null,
        e("button", {
          type: "button", className: "YyYd_a_discard",
          disabled: !state.dirty || state.saving,
          onClick: props.discard
        }, t("discard")),
        e("button", {
          type: "button", className: "YyYd_a_save",
          disabled: blocked,
          onClick: props.save
        }, t(state.saving ? "saving" : "save"))
      )
    ) : null
  );
}
/** GLM 视觉模型插件的 browser 半边：把设置卡片注册进 `settings.plugin.item`。
 *
 * 自包含 bundle：工厂内唯一 value-import 是 `require("react")`，其余 DSH 能力全经
 * `exports.inject` 短名 + `ctx.xxx` 接入（slots/locale/connection/remote/settingsScope），
 * 满足 client bundle purity gate（不 value-import 其它 @deepseek-ai 包）。
 *
 * @module glm-vision-plugin/client
 */
import * as React from "react";

const e = React.createElement;

/** 本插件卡片所属的设置命名空间（host 半边用 settingsNamespace("glm-vision") 注册）。 */
const GLM_VISION_NS = "glm-vision";
/** 卡片字典所在的共享命名空间（与 settings section 的 locale 一致）。 */
const NS = "glm-vision";
/** 卡片默认写入的 credentials 引用名（host 端默认一致）。 */
const DEFAULT_API_KEY_REF = "ZHIPU_API_KEY";
/** 卡片默认端点（与 host 默认一致，仅在展示空值时用作占位说明）。 */
const DEFAULT_BASE_URL = "https://open.bigmodel.cn/api/paas/v4";
/** 卡片默认模型（与 host 默认一致）。 */
const DEFAULT_MODEL = "glm-4.6v-flash";

/* ------------------------------------------------------------------ */
/* 内联样式（避免 CSS module 构建依赖）                                   */
/* ------------------------------------------------------------------ */
const CSS = `
.glv-card{flex-direction:column;display:flex}
.glv-head{flex-direction:column;gap:2px;padding-bottom:12px;border-bottom:1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2))}
.glv-title{margin:0;font-size:15px;font-weight:600;color:var(--dsw-alias-label-primary,#1a1a1a)}
.glv-desc{margin:0;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.glv-badges{align-items:center;gap:8px;display:flex;padding-top:10px}
.glv-badge{white-space:nowrap;background:var(--dsw-alias-bg-module-platform, rgba(128,128,128,.12));color:var(--dsw-alias-label-secondary,#666);border-radius:999px;padding:1px 8px;font-size:11px;font-weight:500;line-height:17px}
.glv-field{flex-direction:column;gap:6px;padding:12px 0;display:flex}
.glv-field+.glv-field{border-top:1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2))}
.glv-row{align-items:center;gap:8px;display:flex}
.glv-label{min-width:0;flex:1;font-size:13px;font-weight:500;line-height:1.5;color:var(--dsw-alias-label-primary,#1a1a1a)}
.glv-reset{font:inherit;color:var(--dsw-alias-label-secondary,#666);cursor:pointer;background:none;border:none;padding:0;font-size:12px;line-height:1.5}
.glv-input{border:1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2));background:var(--dsw-alias-bg-layer-3,#fff);height:34px;font:inherit;color:var(--dsw-alias-label-primary,#1a1a1a);border-radius:8px;padding:0 12px;font-size:13px}
.glv-input:focus-visible{border-color:var(--dsw-alias-brand-primary,#4f7cff);outline:none}
.glv-input:disabled{color:var(--dsw-alias-label-tertiary,#bbb);cursor:default}
.glv-inputInvalid{border-color:var(--dsw-alias-label-error,#e04444)}
.glv-hint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary,#8a8a8a)}
.glv-invalid{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-error,#e04444)}
.glv-actions{align-items:center;gap:10px;display:flex;flex-wrap:wrap;padding-top:14px;border-top:1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2))}
.glv-btn{border:1px solid var(--dsw-alias-border-l2, rgba(128,128,128,.2));background:var(--dsw-alias-bg-module-platform, rgba(128,128,128,.08));color:var(--dsw-alias-label-primary,#1a1a1a);border-radius:8px;padding:6px 14px;font:inherit;font-size:13px;cursor:pointer}
.glv-btn:hover:not(:disabled){background:var(--dsw-alias-bg-layer-2, rgba(128,128,128,.14))}
.glv-btn:disabled{cursor:default;opacity:.6}
.glv-btnPrimary{background:var(--dsw-alias-brand-primary,#4f7cff);border-color:var(--dsw-alias-brand-primary,#4f7cff);color:#fff}
.glv-switch{align-items:center;gap:8px;display:flex;cursor:pointer}
.glv-switch input{width:16px;height:16px;accent-color:var(--dsw-alias-brand-primary,#4f7cff);cursor:pointer}
.glv-switch:disabled{cursor:default;opacity:.6}
.glv-switchText{font-size:13px;color:var(--dsw-alias-label-secondary,#666)}
.glv-btnPrimary:hover:not(:disabled){background:var(--dsw-alias-brand-primary,#4f7cff);opacity:.9}
`;
function ensureCss() {
  if (typeof document === "undefined") return;
  if (document.querySelector("style[data-plugin-css=\\\"glm-vision\\\"]")) return;
  const tag = document.createElement("style");
  tag.dataset.pluginCss = "glm-vision";
  tag.textContent = CSS;
  document.head.appendChild(tag);
}
ensureCss();

/* ------------------------------------------------------------------ */
/* TinyStore：createSnapshotStore 的最小等价（getSnapshot/subscribe/set）  */
/* ------------------------------------------------------------------ */
interface Store<T> {
  getSnapshot(): T;
  set(next: T): void;
  subscribe(listener: () => void): () => void;
}
function createStore<T>(initial: T): Store<T> {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getSnapshot: () => state,
    set: (next) => {
      state = next;
      for (const l of [...listeners]) l();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}

/* ------------------------------------------------------------------ */
/* 字段转换 spec（textField / numberField）                               */
/* ------------------------------------------------------------------ */
interface FieldSpec {
  field: string;
  format(value: unknown): string;
  parse(text: string): { kind: "set"; value: unknown } | { kind: "clear" } | undefined;
}
function textField(field: string): FieldSpec {
  return {
    field,
    format: (value) => (typeof value === "string" ? value : ""),
    parse: (text) => {
      const trimmed = text.trim();
      return trimmed === "" ? { kind: "clear" } : { kind: "set", value: trimmed };
    }
  };
}
function numberField(field: string): FieldSpec {
  return {
    field,
    format: (value) => (typeof value === "number" ? String(value) : ""),
    parse: (text) => {
      const trimmed = text.trim();
      if (trimmed === "") return { kind: "clear" };
      const parsed = Number(trimmed);
      return Number.isFinite(parsed) ? { kind: "set", value: parsed } : undefined;
    }
  };
}
function booleanField(field: string): FieldSpec {
  return {
    field,
    format: (value) => (value === true ? "true" : value === false ? "false" : ""),
    parse: (text) => {
      const trimmed = text.trim();
      if (trimmed === "") return { kind: "clear" };
      if (trimmed === "true") return { kind: "set", value: true };
      if (trimmed === "false") return { kind: "set", value: false };
      return undefined;
    }
  };
}

/* ------------------------------------------------------------------ */
/* CardForm：staging 草稿 + 保存语义（对齐 settings-plugins 的 CardForm）   */
/* ------------------------------------------------------------------ */
interface ScopeLike {
  getSnapshot(): { status: string; writable: boolean; value?: any; base?: any; user?: any };
  subscribe(listener: () => void): () => void;
  set(field: string, value: unknown): Promise<unknown>;
  unset(field: string): Promise<unknown>;
}
interface FieldState {
  text: string;
  overridden: boolean;
  invalid: boolean;
}
interface ShellState {
  available: boolean;
  writable: boolean;
  dirty: boolean;
  invalid: boolean;
  saving: boolean;
  failed: boolean;
}
interface CardFormLike {
  shell(): ShellState;
  field(name: string): FieldState;
  actions(): {
    edit: (field: string, text: string) => void;
    resetField: (field: string) => void;
    save: () => void;
    discard: () => void;
  };
  bind(project: () => unknown): Store<unknown>;
}
class CardForm implements CardFormLike {
  private scope: ScopeLike;
  private specs: Map<string, FieldSpec>;
  private secretSpecs: Map<string, { field: string; write: (text: string) => Promise<boolean> }>;
  private staged = new Map<string, { text: string; clear: boolean }>();
  private listeners = new Set<() => void>();
  private saving = false;
  private failed = false;

  constructor(
    scope: ScopeLike,
    specs: FieldSpec[],
    secrets: { field: string; write: (text: string) => Promise<boolean> }[] = []
  ) {
    this.scope = scope;
    this.specs = new Map(specs.map((s) => [s.field, s]));
    this.secretSpecs = new Map(secrets.map((s) => [s.field, s]));
    scope.subscribe(() => this.publish());
  }

  private publish() {
    for (const l of [...this.listeners]) l();
  }
  private spec(field: string): FieldSpec {
    const spec = this.specs.get(field);
    if (!spec) throw new Error("glm-vision card has no field " + field);
    return spec;
  }
  private sectionValue(field: string) {
    return this.scope.getSnapshot().value?.[field];
  }
  private baseValue(field: string) {
    return this.scope.getSnapshot().base?.[field];
  }
  private userLayer() {
    return this.scope.getSnapshot().user;
  }
  private stored(field: string): boolean {
    const user = this.userLayer();
    return user !== undefined && Object.hasOwn(user, field);
  }

  shell(): ShellState {
    const snapshot = this.scope.getSnapshot();
    const plan = this.plan();
    return {
      available: snapshot.status === "ready",
      writable: snapshot.writable,
      dirty: plan.length > 0,
      invalid: plan.some((item) => item.run === undefined),
      saving: this.saving,
      failed: this.failed
    };
  }

  field(name: string): FieldState {
    const staged = this.staged.get(name);
    if (this.secretSpecs.has(name)) {
      return { text: staged?.text ?? "", overridden: false, invalid: false };
    }
    const spec = this.spec(name);
    if (staged === undefined) {
      return { text: spec.format(this.sectionValue(name)), overridden: this.stored(name), invalid: false };
    }
    const write = staged.clear ? { kind: "clear" as const } : spec.parse(staged.text);
    return { text: staged.text, overridden: write?.kind === "set", invalid: write === undefined };
  }

  private plan(): { field: string; run?: () => Promise<boolean> }[] {
    const plan: { field: string; run?: () => Promise<boolean> }[] = [];
    for (const [field, staged] of this.staged) {
      const secret = this.secretSpecs.get(field);
      if (secret !== undefined) {
        const value = staged.text.trim();
        if (value !== "") plan.push({ field, run: () => secret.write(value) });
        continue;
      }
      const spec = this.spec(field);
      if (staged.clear) {
        if (this.stored(field)) plan.push({ field, run: async () => { await this.scope.unset(field); return !this.stored(field); } });
        continue;
      }
      if (staged.text === spec.format(this.sectionValue(field))) continue;
      const write = spec.parse(staged.text);
      if (write === undefined) plan.push({ field, run: undefined });
      else if (write.kind === "clear") plan.push({ field, run: async () => { await this.scope.unset(field); return !this.stored(field); } });
      else plan.push({ field, run: async () => { await this.scope.set(field, write.value); return this.userLayer()?.[field] === write.value; } });
    }
    return plan;
  }

  private stage(field: string, edit: { text: string; clear: boolean }) {
    this.staged.set(field, edit);
    this.failed = false;
    this.publish();
  }

  actions() {
    return {
      edit: (field: string, text: string) => this.stage(field, { text, clear: false }),
      resetField: (field: string) => this.stage(field, { text: this.spec(field).format(this.baseValue(field)), clear: true }),
      save: () => this.save(),
      discard: () => {
        if (this.staged.size === 0 && !this.failed) return;
        this.staged.clear();
        this.failed = false;
        this.publish();
      }
    };
  }

  private async save() {
    const plan = this.plan();
    const writes = plan.flatMap((item) => (item.run === undefined ? [] : [item.run]));
    if (plan.length === 0 || this.saving || writes.length !== plan.length) return;
    this.saving = true;
    this.failed = false;
    this.publish();
    let landed = true;
    for (const write of writes) landed = (await write()) && landed;
    if (landed) this.staged.clear();
    this.saving = false;
    this.failed = !landed;
    this.publish();
  }

  bind(project: () => unknown): Store<unknown> {
    const store = createStore(project());
    this.listeners.add(() => {
      store.set(project());
    });
    return store;
  }
}

/* ------------------------------------------------------------------ */
/* Controller：settingsScope + credentials 域 → 卡片投影                    */
/* ------------------------------------------------------------------ */
interface ApiLike {
  credentials: {
    describe(args: { refs: string[] }): Promise<{ result: { ok: boolean; value?: { credentials: Record<string, { configured: boolean; writable: boolean }> } } }>;
    set(args: { ref: string; value: string }): Promise<unknown>;
  };
}
function refOf(snapshot: { value?: any }): string {
  const declared = snapshot.value?.apiKeyEnv;
  return declared !== undefined && declared.length > 0 ? declared : DEFAULT_API_KEY_REF;
}
class GlmVisionCardController {
  private form: CardForm;
  private store: Store<any>;
  private credential = { ref: "", configured: false, writable: true };

  constructor(private scope: ScopeLike, private api: ApiLike) {
    this.form = new CardForm(
      scope,
      [textField("baseURL"), textField("model"), numberField("temperature"), booleanField("routePastedImages")],
      [{ field: "apiKey", write: (text) => this.writeKey(text) }]
    );
    this.store = this.form.bind(() => this.projection());
    scope.subscribe(() => this.readCredential());
    this.readCredential();
  }

  projection() {
    return {
      ...this.form.shell(),
      baseURL: this.form.field("baseURL"),
      model: this.form.field("model"),
      temperature: this.form.field("temperature"),
      routePastedImages: this.form.field("routePastedImages"),
      apiKey: this.form.field("apiKey"),
      apiKeyConfigured: this.credential.configured,
      apiKeyWritable: this.credential.writable
    };
  }

  async readCredential() {
    const ref = refOf(this.scope.getSnapshot());
    if (ref !== this.credential.ref) {
      this.credential = { ref, configured: false, writable: true };
      this.store.set(this.projection());
    }
    let response;
    try {
      response = await this.api.credentials.describe({ refs: [ref] });
    } catch {
      return;
    }
    if (!response.result.ok || ref !== refOf(this.scope.getSnapshot())) return;
    const view = response.result.value?.credentials?.[ref];
    const next = { ref, configured: view?.configured ?? false, writable: view?.writable ?? true };
    if (next.configured === this.credential.configured && next.writable === this.credential.writable) return;
    this.credential = next;
    this.store.set(this.projection());
  }

  refreshCredential(ref: string) {
    if (ref !== this.credential.ref) return;
    this.readCredential();
  }

  async writeKey(value: string) {
    try {
      await this.api.credentials.set({ ref: refOf(this.scope.getSnapshot()), value });
    } catch {
      /* 写失败由 readCredential 回读真实状态 */
    }
    await this.readCredential();
    return this.credential.configured;
  }

  inject() {
    return { hooks: { glmVisionCard: this.store }, ...this.form.actions() };
  }
}

/* ------------------------------------------------------------------ */
/* React 组件（createElement，自包含）                                       */
/* ------------------------------------------------------------------ */
function SecretField(props: any) {
  return e(
    "div",
    { className: "glv-field" },
    e("div", { className: "glv-row" }, e("label", { className: "glv-label", htmlFor: props.id }, props.label),
      e("span", { className: "glv-badge" }, props.stateLabel)),
    e("input", {
      id: props.id,
      className: "glv-input",
      type: "password",
      autoComplete: "off",
      placeholder: props.placeholder,
      disabled: props.disabled,
      value: props.text,
      onChange: (ev: any) => props.onEdit(ev.target.value)
    }),
    e("p", { className: "glv-hint" }, props.hint)
  );
}
function ValueField(props: any) {
  const invalid = props.invalid;
  return e(
    "div",
    { className: "glv-field" },
    e("div", { className: "glv-row" },
      e("label", { className: "glv-label", htmlFor: props.id }, props.label),
      props.overridden && !invalid ? e("span", { className: "glv-badge" }, props.overriddenLabel) : null,
      props.overridden && !invalid ? e("button", { type: "button", className: "glv-reset", onClick: props.onReset }, props.resetLabel) : null),
    e("input", {
      id: props.id,
      className: invalid ? "glv-input glv-inputInvalid" : "glv-input",
      type: props.numeric ? "number" : "text",
      disabled: props.disabled,
      value: props.text,
      onChange: (ev: any) => props.onEdit(ev.target.value)
    }),
    invalid ? e("p", { className: "glv-invalid" }, props.invalidLabel) : e("p", { className: "glv-hint" }, props.hint)
  );
}
function SwitchField(props: any) {
  const checked = props.text === "true";
  return e(
    "div",
    { className: "glv-field" },
    e("div", { className: "glv-row" },
      e("label", { className: "glv-label", htmlFor: props.id }, props.label),
      props.overridden && !props.invalid ? e("span", { className: "glv-badge" }, props.overriddenLabel) : null,
      props.overridden && !props.invalid ? e("button", { type: "button", className: "glv-reset", onClick: props.onReset }, props.resetLabel) : null),
    e("label", { className: "glv-switch" },
      e("input", {
        id: props.id,
        type: "checkbox",
        checked,
        disabled: props.disabled,
        onChange: (ev: any) => props.onEdit(ev.target.checked ? "true" : "false")
      }),
      e("span", { className: "glv-switchText" }, checked ? props.checkedLabel : props.uncheckedLabel)),
    e("p", { className: "glv-hint" }, props.hint)
  );
}

/* ------------------------------------------------------------------ */
/* locale 字典                                                          */
/* ------------------------------------------------------------------ */
const en = {
  overridden: "Overridden",
  reset: "Reset to default",
  save: "Save",
  saving: "Saving…",
  discard: "Discard",
  saveFailed: "The deployment did not accept these values; they were left for you to correct.",
  invalid: "Enter a value, or leave blank to use the default.",
  invalidNumber: "Enter a number, or leave blank to use the default.",
  glmVisionTitle: "GLM vision",
  glmVisionDescription: "Analyze images with Zhipu's GLM vision model (analyze_image tool).",
  glmVisionConfigured: "Configured",
  glmVisionNotConfigured: "Not configured",
  glmVisionApiKey: "API key",
  glmVisionApiKeyHint: "Stored in the credentials domain (ref " + DEFAULT_API_KEY_REF + "). Leave blank to keep the current key.",
  glmVisionApiKeySet: "A key is configured.",
  glmVisionApiKeyUnset: "No key configured; the tool is unavailable until one is.",
  glmVisionBaseUrl: "Endpoint",
  glmVisionBaseUrlHint: "Leave blank to use " + DEFAULT_BASE_URL + ".",
  glmVisionModel: "Model",
  glmVisionModelHint: "Leave blank to use " + DEFAULT_MODEL + ".",
  glmVisionTemperature: "Temperature",
  glmVisionTemperatureHint: "Sampling temperature 0–2; leave blank to use the default.",
  glmVisionRoutePasted: "Route pasted images to GLM",
  glmVisionRoutePastedHint: "When on, pasted images are analyzed by the GLM vision model and replaced with their text description before reaching the local model. When off, images go to the local model as-is.",
  on: "On",
  off: "Off",
  collapse: "Collapse",
  expand: "Expand",
  unsaved: "Unsaved",
  readOnly: "Read-only"
};
const zh = {
  overridden: "已覆盖",
  reset: "恢复默认",
  save: "保存",
  saving: "保存中…",
  discard: "放弃修改",
  saveFailed: "本部署没有接受这些值，已保留供你修改。",
  invalid: "请填写值；留空表示使用默认值。",
  invalidNumber: "请填数字；留空表示使用默认值。",
  glmVisionTitle: "GLM 视觉",
  glmVisionDescription: "用智谱 GLM 视觉模型分析图片（analyze_image 工具）。",
  glmVisionConfigured: "已配置",
  glmVisionNotConfigured: "未配置",
  glmVisionApiKey: "API Key",
  glmVisionApiKeyHint: "存入 credentials 域（引用 " + DEFAULT_API_KEY_REF + "）。留空表示保持当前密钥。",
  glmVisionApiKeySet: "已配置密钥。",
  glmVisionApiKeyUnset: "未配置密钥；配置之前工具不可用。",
  glmVisionBaseUrl: "接口地址",
  glmVisionBaseUrlHint: "留空则使用 " + DEFAULT_BASE_URL + "。",
  glmVisionModel: "模型",
  glmVisionModelHint: "留空则使用 " + DEFAULT_MODEL + "。",
  glmVisionTemperature: "温度",
  glmVisionTemperatureHint: "采样温度 0–2；留空表示使用默认值。",
  glmVisionRoutePasted: "粘贴图片路由到 GLM",
  glmVisionRoutePastedHint: "开启后,粘贴的图片先由 GLM 视觉模型分析并替换为文字描述,再交给本地模型;关闭则原图直发本地模型。",
  on: "开",
  off: "关",
  collapse: "收起",
  expand: "展开",
  unsaved: "未保存",
  readOnly: "只读"
};

/* ------------------------------------------------------------------ */
/* apply：注册卡片进 settings.plugin.item                                  */
/* ------------------------------------------------------------------ */
/** 所需服务（cordis fiber inject 短名）。 */
const inject = ["slots", "locale", "connection", "remote", "settingsScope"];

function apply(ctx: any) {
  const { api } = ctx.get("connection");
  const t = ctx.locale.bind(NS);
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), "glm-vision: card dictionaries");
  const card = new GlmVisionCardController(ctx.settingsScope.bind({ namespace: GLM_VISION_NS }), api);
  ctx.effect(() => ctx.remote.$on("credentials/updated", (ref: string) => card.refreshCredential(ref)), "glm-vision: credential invalidations");
  ctx.slots.inject("settings.plugin.item", function* () {
    yield ctx.slots.register(
      { name: "settings.plugin.item", key: GLM_VISION_NS, locale: NS, inject: () => card.inject() },
      GlmVisionCard
    );
  });
}

export { apply, inject };
