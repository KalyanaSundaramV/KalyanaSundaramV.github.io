/** Pure gate shared with the R3F outline; prevents drawing detached/empty parts. */
export function canOutlineSelection(
  partId:string|null,failed:boolean,available:boolean,survivingVolume:number,
):boolean {
  return Boolean(partId)&&!failed&&available&&Number.isFinite(survivingVolume)&&survivingVolume>1e-8;
}
