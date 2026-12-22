export const clinicalSuggestions = {
  route: ["Oral","IV","IM","SC","ID","Topical","Inhalation","Sublingual","Buccal","Rectal","Vaginal","Ophthalmic","Otic","Nasal","Enteral / NG tube","Intrathecal","Intra-articular"],
  frequency: ["Once","STAT","OD","BD","TDS","QID","Every 4 hours","Every 6 hours","Every 8 hours","Every 12 hours","At bedtime (HS)","Before meals (AC)","After meals (PC)","PRN","SOS","As prescribed"],
  medication_status: ["Current","Held","Discontinued","Pending","Completed"],
  risk_category: ["Low","Medium","High","Critical"],
  fluid_infusion_name: ["0.9% Sodium Chloride (Normal Saline)","Ringer's Lactate","5% Dextrose (D5W)","10% Dextrose (D10W)","DNS (Dextrose Normal Saline)","Half Normal Saline (0.45% NaCl)","Plasma-Lyte","As prescribed"],
  fluid_status: ["Not started","Running","Paused","Completed","Stopped","On hold"],
  transfusion_status: ["Not started","Running","Completed","Stopped","Reaction suspected","Reaction reported"],
  blood_component: ["Packed Red Blood Cells (PRBC)","Whole Blood","Platelets","Fresh Frozen Plasma (FFP)","Cryoprecipitate","Other component — enter details"],
  device_type: ["Peripheral IV cannula","Central venous catheter (CVC)","PICC line","Arterial line","Urinary catheter (Foley)","Ryle's / NG tube","PEG tube","Tracheostomy tube","Chest drain","Surgical drain","Other device — enter details"],
  patency_condition: ["Patent","Not patent / blocked","Leaking","Redness / inflammation","Clean, dry and intact","Dislodged","Needs review"],
  fall_risk: ["Low","Moderate","High","Not assessed"],
  pressure_injury_risk: ["Low","Moderate","High","Not assessed"],
  pending_investigations: ["CBC","RFT","LFT","Serum electrolytes","Blood glucose","Blood culture","Urine culture","ECG","Chest X-ray","Ultrasound","CT scan","MRI","Other — enter test name"],
  priority: ["Critical","High","Medium","Low"],
  completion_status_reason_pending: ["Pending","In progress","Completed","Partially completed","Deferred","Not done — document reason"],
  neuro_consciousness_avpu: ["Alert","Responds to Voice","Responds to Pain","Unresponsive","Not assessed — document reason"],
  resp_oxygen_support: ["Room air","Nasal cannula","Simple face mask","Venturi mask","Non-rebreather mask","High-flow nasal cannula (HFNC)","Non-invasive ventilation (CPAP/BiPAP)","Invasive ventilator","Tracheostomy oxygen","Other — document device"],
  nutrition_diet_route: ["Oral — regular diet","Oral — modified texture","NPO","Nasogastric (NG) tube","PEG / gastrostomy","Jejunostomy tube","Parenteral nutrition","Other — document route"],
  mobility_assistance: ["Independent","Supervision required","One-person assistance","Two-person assistance","Transfer aid required","Bed-bound","On bed rest as prescribed","Other — document"],
  patient_isolation_precautions: ["Standard precautions","Contact precautions","Droplet precautions","Airborne precautions","Protective isolation","Combined precautions — specify","No additional isolation documented","Other — verify current order"],
};

export function buildClinicalSuggestionViewModel(fieldKey) {
  const options = clinicalSuggestions[fieldKey];
  if (!Array.isArray(options) || !options.length) return null;
  return {
    ariaLabel: `${String(fieldKey).replaceAll("_", " ")} — select an option`,
    options: options.map(label => ({
      label,
      value: fieldKey === "risk_category" ? label.toLowerCase() : label
    }))
  };
}
