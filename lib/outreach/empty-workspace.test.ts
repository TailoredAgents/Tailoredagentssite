import React from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it,vi} from "vitest";
import {Outreach} from "@/components/outreach/workspace";
import type {Workspace} from "@/lib/outreach/workspace";

vi.mock("next/navigation",()=>({useRouter:()=>({})}));
vi.mock("@/lib/outreach/actions",()=>({saveOutreachDetails:vi.fn()}));
vi.mock("@/components/outreach/booking",()=>({Booking:()=>null}));
vi.mock("@/components/outreach/follow-up",()=>({FollowUp:()=>null}));

describe("empty Outreach workspace",()=>{
  it("keeps the contacts, conversation and notes panes visible before the first import",()=>{
    const data:Workspace={q:"",filter:"all",total:0,lists:[],active:undefined,page:1,pages:1,members:[],selected:undefined,channels:null,report:null,editable:true};
    vi.stubGlobal("React", React);
    let html: string;
    try { html=renderToStaticMarkup(React.createElement(Outreach,{data,cookie:"fixture",detailOpen:false})); }
    finally { vi.unstubAllGlobals(); }
    expect(html).toContain('aria-label="Contacts"');
    expect(html).toContain('aria-label="Conversation"');
    expect(html).toContain('aria-label="Contact notes and details"');
    expect(html).toContain("Import CSV");
  });
});
