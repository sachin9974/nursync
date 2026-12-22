/**
 * Cell routing registry. This is configuration-only and never selects a
 * tenant from URL or browser storage. No multi-cell topology is enabled.
 */
export function createCellRouter(cells = []) {
 if(!Array.isArray(cells))throw new TypeError("Cell definitions must be an array.");
 const map=new Map();
 for(const cell of cells){if(!cell||typeof cell!=="object"||typeof cell.tenantId!=="string"||!cell.tenantId.trim()||typeof cell.cellId!=="string"||!cell.cellId.trim())throw new TypeError("Each cell requires tenantId and cellId.");if(map.has(cell.tenantId))throw new Error("Duplicate tenant cell mapping.");map.set(cell.tenantId,Object.freeze({tenantId:cell.tenantId,cellId:cell.cellId,status:cell.status||"inactive"}));}
 function resolve(tenantId){if(typeof tenantId!=="string"||!tenantId.trim())throw new TypeError("Authenticated tenant ID is required.");const cell=map.get(tenantId);if(!cell||cell.status!=="active")throw new Error("No active cell is configured for this tenant.");return cell;}
 return Object.freeze({resolve,list:()=>Object.freeze([...map.values()])});
}
