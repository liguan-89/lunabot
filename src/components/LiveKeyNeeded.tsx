import { useEffect, useId } from "react";
import { KeyRound } from "lucide-react";

import { liveDisclosure } from "@/lib/call-mode";
import { dismissLiveNotice } from "@/lib/live-call-media";
import { t } from "@/lib/i18n";
import { useStore } from "@/state/store";
import { openKeySettings } from "./keys/key-focus";
import { LiveKeySetup } from "./LiveKeySetup";
import { LiveProviderSettings } from "./LiveProviderSettings";

export function LiveKeyNeeded() {
  const { state, dispatch } = useStore();
  const titleId = useId();
  const live = state.config?.live;
  const provider = live?.provider ?? "openai";
  const azure = provider === "azure";
  // Doubao and Qwen are the person's own services: their credential is entered in place, like Azure's.
  const own = provider === "volc" || provider === "qwen";
  // A key is tied to the endpoint it is saved for, so the endpoint comes first.
  const keyForm = (azure && Boolean(live?.azureEndpoint) && live?.keySource !== "live") || (own && live?.keySource !== "live");
  const headingKey = provider === "volc" ? "call.live.needsVolc" : provider === "qwen" ? "call.live.needsQwen" : azure ? "call.live.needsAzure" : "call.live.needsKey";
  return <section aria-labelledby={titleId} className="flex flex-col gap-2.5 rounded-xl border border-hairline bg-panel p-4 text-left text-[13px]">
    <div className="flex items-start gap-2.5">
      <KeyRound size={16} className="mt-0.5 shrink-0 text-ink-secondary" aria-hidden="true" />
      <h2 id={titleId} className="text-[14px] font-medium leading-[1.4] text-ink">{t(headingKey)}</h2>
    </div>
    <LiveProviderSettings />
    {(azure || own) && <DismissWhenReady ready={live?.configured === true} />}
    {keyForm && <LiveKeySetup compact onSaved={() => {}} />}
    {!azure && !own && <button type="button" className="ui-button ui-button-primary self-start" onClick={() => { dismissLiveNotice(); dispatch(openKeySettings("liveKey")); }}>{t("call.live.openApiKeys")}</button>}
    <p className="text-[12px] leading-[1.45] text-ink-tertiary">{!keyForm && `${liveDisclosure({ cloudHome: state.config?.cloudHome === true, azure, own })} `}{t(azure ? "call.live.azureCost" : own ? "call.live.ownCost" : "call.live.cost")}</p>
  </section>;
}

function DismissWhenReady({ ready }: { ready: boolean }) {
  useEffect(() => {
    if (ready) dismissLiveNotice();
  }, [ready]);
  return null;
}
