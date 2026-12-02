"use client";

import { ActionForm } from "@/components/action-form";
import type { NotificationModule } from "@/lib/server/platform-notifications";

const endpoint = "/api/account/notifications";
export function MarkRead({id}:{id:string}) {
  return <ActionForm endpoint={endpoint} button="Mark as read" data={()=>({action:"read",id})}/>;
}
export function Preference({module,enabled,label}:{module:NotificationModule;enabled:boolean;label:string}) {
  return <ActionForm endpoint={endpoint} button={enabled?`Mute ${label} updates`:`Enable ${label} updates`}
    data={()=>({action:"preference",module,enabled:!enabled})}/>;
}
