import React from "react";
import {DestructionHUD} from "./DestructionHUD";
import type {StructuralSnapshot} from "../feedback/contracts";
/** Mount as HTML sibling above the WebGL canvas; never inside the postprocessing composer. */
export function FeedbackOverlay({snapshot,highContrast=false}:{snapshot:StructuralSnapshot;highContrast?:boolean}){
 return <aside style={{position:"absolute",left:12,top:180,zIndex:45,pointerEvents:"none",fontSize:12,maxWidth:"min(300px, calc(100vw - 24px))"}}><DestructionHUD snapshot={snapshot} highContrast={highContrast}/></aside>;
}
