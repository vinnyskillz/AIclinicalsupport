// =====================================================
// KNH-DSS v3 — Main Application Logic
// Global clinical decision support with MOH Kenya +
// international guideline integration and live AI.
// =====================================================

// ── SESSION GATE ──
(function requireSession() {
  const raw = sessionStorage.getItem('knhdss_session') || localStorage.getItem('knhdss_session');
  if (!raw) { window.location.href = 'login.html'; }
})();

function getSession() {
  const raw = sessionStorage.getItem('knhdss_session') || localStorage.getItem('knhdss_session');
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}
function clearSession() {
  sessionStorage.removeItem('knhdss_session');
  localStorage.removeItem('knhdss_session');
}

// ── PASSWORD HASHING (mirrors login.js) ──
async function sha256(str) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── SYMPTOM LIST (54 items, global coverage) ──
const SYMPTOMS = [
  'Fever','Chills','Night sweats','Headache','Fatigue','Malaise','Loss of appetite',
  'Nausea','Vomiting','Diarrhoea','Abdominal pain','Bloating','Constipation',
  'Cough','Productive cough','Shortness of breath','Chest pain','Wheezing','Haemoptysis',
  'Sore throat','Runny nose','Nasal congestion','Ear pain',
  'Rash','Itching','Skin redness','Swelling / oedema','Jaundice',
  'Joint pain','Muscle aches','Back pain','Neck stiffness',
  'Dysuria','Increased urinary frequency','Flank pain','Vaginal discharge',
  'Polyuria','Polydipsia','Weight loss','Weight gain',
  'Palpitations','Dizziness','Syncope / fainting',
  'Altered mental status','Seizures','Focal weakness','Vision changes','Photophobia',
  'Bleeding / bruising','Lymph node swelling',
  'Insomnia','Low mood','Anxiety','Anhedonia'
];

// ── GLOBAL DISEASE DATABASE (29 conditions, 9 systems) ──
const DISEASE_DATABASE = {
  // -- RESPIRATORY --
  'Upper Respiratory Tract Infection': {
    symptoms: ['Sore throat','Runny nose','Nasal congestion','Cough','Fever','Headache','Fatigue'],
    icd: 'J06.9', system: 'Respiratory',
    prevalenceWeight: 0.9,
    guideline: 'NICE CG69 / WHO ARI Guidelines / MOH Kenya IMNCI',
    section: 'Acute URTI Management',
    treatment: 'Supportive: rest, hydration, paracetamol or ibuprofen for fever and pain. No routine antibiotics — indicated only for confirmed secondary bacterial infection or high-risk patients. Safety net: review if symptoms worsen or persist beyond 10 days.',
    keyFactors: ['Nasal symptoms','Sore throat','Absence of lower respiratory signs'],
    redFlags: ['Stridor','High fever >39°C in child','Drooling','Neck stiffness'],
    urgency: 'Routine'
  },
  'Community-Acquired Pneumonia': {
    symptoms: ['Fever','Productive cough','Shortness of breath','Chest pain','Fatigue','Chills','Haemoptysis'],
    icd: 'J18.9', system: 'Respiratory',
    prevalenceWeight: 0.75,
    guideline: 'NICE NG138 / BTS CAP Guideline / MOH Kenya Standard Treatment Guidelines',
    section: 'Community-Acquired Pneumonia',
    treatment: 'Assess severity using CURB-65. Mild (score 0–1): oral amoxicillin 500mg TDS 5 days, or doxycycline as per MOH Kenya STG. Moderate (score 2): oral co-amoxiclav + macrolide. Severe (score ≥3): hospital admission, IV antibiotics. Monitor SpO₂; oxygen if <94%.',
    keyFactors: ['Productive cough','Fever','Respiratory compromise'],
    redFlags: ['SpO₂ <92%','RR >30/min','Confusion','Hypotension'],
    urgency: 'Urgent'
  },
  'Asthma Exacerbation': {
    symptoms: ['Wheezing','Shortness of breath','Chest pain','Cough','Fatigue'],
    icd: 'J45.901', system: 'Respiratory',
    prevalenceWeight: 0.6,
    guideline: 'GINA 2024 / NICE QS25 / MOH Kenya Asthma Protocol',
    section: 'Acute Exacerbation',
    treatment: 'Mild: SABA via spacer 2–4 puffs every 20 min × 3. Moderate: SABA + oral prednisolone 40mg daily × 5 days. Severe (SpO₂ <92%, silent chest): nebulised SABA + ipratropium, IV magnesium, immediate escalation. MOH Kenya: salbutamol MDI per Essential Medicines List.',
    keyFactors: ['Expiratory wheeze','Episodic onset','Known asthma history'],
    redFlags: ['Silent chest','SpO₂ <92%','Inability to speak in sentences','Cyanosis'],
    urgency: 'Urgent'
  },
  'COPD Exacerbation': {
    symptoms: ['Shortness of breath','Productive cough','Wheezing','Fatigue','Chest pain'],
    icd: 'J44.1', system: 'Respiratory',
    prevalenceWeight: 0.5,
    guideline: 'GOLD 2024 / NICE NG115 / MOH Kenya STG Respiratory',
    section: 'Exacerbation Management',
    treatment: 'SABA + SAMA bronchodilators. Short oral corticosteroid course (prednisolone 30mg × 5 days). Antibiotics if increased sputum purulence, volume, or dyspnoea (co-amoxiclav or doxycycline per MOH STG). Target SpO₂ 88–92% in hypercapnic patients — avoid high-flow oxygen.',
    keyFactors: ['Smoking history','Worsening baseline dyspnoea','Increased sputum'],
    redFlags: ['Acute confusion','SpO₂ <88%','Unable to complete sentences','Cyanosis'],
    urgency: 'Urgent'
  },
  // -- INFECTIOUS --
  'Malaria (Uncomplicated)': {
    symptoms: ['Fever','Chills','Headache','Fatigue','Nausea','Vomiting','Muscle aches','Sweating'],
    icd: 'B54', system: 'Infectious',
    prevalenceWeight: 0.85,
    guideline: 'WHO Malaria Treatment Guidelines 2022 / MOH Kenya Malaria Guidelines 2019',
    section: 'Uncomplicated Malaria',
    treatment: 'Confirm with malaria RDT or microscopy before treatment per MOH Kenya. First-line: Artemether-Lumefantrine (AL) — the MOH Kenya standard ACT. Artemisinin-Piperaquine alternative per national formulary. Supportive: antipyretics, oral fluids. Mandatory follow-up at day 3; review if vomiting persists.',
    keyFactors: ['Cyclical fever','Travel/residence in endemic area','Chills and rigors'],
    redFlags: ['Impaired consciousness','Severe anaemia','Haemoglobinuria','Seizures','Respiratory distress','Jaundice'],
    urgency: 'Urgent'
  },
  'Severe Malaria (Screening)': {
    symptoms: ['Fever','Altered mental status','Seizures','Jaundice','Shortness of breath','Vomiting'],
    icd: 'B50.0', system: 'Infectious',
    prevalenceWeight: 0.4,
    guideline: 'WHO Severe Malaria Guidelines 2022 / MOH Kenya Clinical Guidelines',
    section: 'Severe Malaria — Emergency',
    treatment: 'EMERGENCY: IV Artesunate is first-line per WHO and MOH Kenya. Pre-referral: rectal artesunate if IV access unavailable. Admit immediately — manage airway, breathing, circulation. Monitor blood glucose (hypoglycaemia common). Transfuse for Hb <7g/dL with compromise.',
    keyFactors: ['Confirmed or suspected malaria with severe features'],
    redFlags: ['Altered consciousness','Seizures','Respiratory distress','Severe anaemia'],
    urgency: 'Emergency'
  },
  'Dengue Fever': {
    symptoms: ['Fever','Severe headache','Muscle aches','Joint pain','Rash','Fatigue','Nausea','Vomiting'],
    icd: 'A90', system: 'Infectious',
    prevalenceWeight: 0.45,
    guideline: 'WHO Dengue Guidelines 2024 / CDC Dengue Clinical Guidance',
    section: 'Dengue Management',
    treatment: 'Supportive: oral rehydration, paracetamol for fever (avoid NSAIDs and aspirin — bleeding risk). Monitor haematocrit and platelet count. Warning signs requiring hospitalisation: persistent vomiting, abdominal pain, bleeding, lethargy, rapid deterioration, plasma leakage. No specific antiviral.',
    keyFactors: ['Biphasic fever','Rash','Thrombocytopaenia on FBC','Endemic area exposure'],
    redFlags: ['Bleeding from any site','Severe abdominal pain','Rapid haematocrit rise','Shock'],
    urgency: 'Urgent'
  },
  'Typhoid Fever': {
    symptoms: ['Fever','Headache','Abdominal pain','Constipation','Fatigue','Nausea','Loss of appetite'],
    icd: 'A01.0', system: 'Infectious',
    prevalenceWeight: 0.55,
    guideline: 'WHO Typhoid Treatment Guidelines / MOH Kenya STG Infectious Diseases',
    section: 'Enteric Fever',
    treatment: 'Blood culture before antibiotics where available. MOH Kenya first-line: Azithromycin 500mg OD × 7 days (oral, uncomplicated). Ceftriaxone IV for severe or resistant cases. Monitor for complications: intestinal perforation, haemorrhage. Isolate and report as notifiable disease.',
    keyFactors: ['Sustained fever','Rose spots (if present)','Hepatosplenomegaly','Stepwise fever pattern'],
    redFlags: ['Intestinal perforation','Haemorrhage','Peritonism','Shock'],
    urgency: 'Urgent'
  },
  'Influenza': {
    symptoms: ['Fever','Chills','Headache','Muscle aches','Fatigue','Cough','Sore throat','Nasal congestion'],
    icd: 'J11.1', system: 'Infectious',
    prevalenceWeight: 0.7,
    guideline: 'WHO Influenza Guidelines / CDC Influenza Treatment / MOH Kenya ILI Protocol',
    section: 'Seasonal Influenza',
    treatment: 'Supportive for most outpatient cases: rest, hydration, paracetamol. Oseltamivir 75mg BD × 5 days for high-risk groups (elderly, immunosuppressed, pregnancy, severe disease) within 48h of symptom onset. MOH: report influenza-like illness clusters per sentinel surveillance.',
    keyFactors: ['Abrupt onset','Prominent systemic symptoms','Seasonal context'],
    redFlags: ['SpO₂ <94%','Dyspnoea','Persistent high fever','Haemoptysis'],
    urgency: 'Routine'
  },
  'COVID-19': {
    symptoms: ['Fever','Cough','Shortness of breath','Fatigue','Loss of appetite','Headache','Muscle aches'],
    icd: 'U07.1', system: 'Infectious',
    prevalenceWeight: 0.6,
    guideline: 'WHO COVID-19 Clinical Management Guideline 2023 / MOH Kenya COVID-19 Protocol',
    section: 'COVID-19 Outpatient Management',
    treatment: 'Mild: self-isolation, symptom management, hydration. Monitor SpO₂ at home. High-risk moderate: nirmatrelvir/ritonavir within 5 days of onset if available. Severe: hospital admission, oxygen, consider dexamethasone 6mg if requiring O₂. Per MOH Kenya national protocol.',
    keyFactors: ['Anosmia/ageusia (if present)','COVID contact history','Cluster presentation'],
    redFlags: ['SpO₂ <94%','RR >30','Persistent chest pain','Confusion'],
    urgency: 'Urgent'
  },
  'Tuberculosis (Screening)': {
    symptoms: ['Cough','Night sweats','Weight loss','Haemoptysis','Fatigue','Fever','Loss of appetite'],
    icd: 'A15.0', system: 'Infectious',
    prevalenceWeight: 0.55,
    guideline: 'WHO TB Treatment Guidelines 2022 / MOH Kenya National TB Programme',
    section: 'TB Suspect — Referral',
    treatment: 'Do not initiate treatment without confirmation. Refer to TB diagnostic unit per MOH Kenya NTP. Collect sputum for Xpert MTB/RIF (GeneXpert). If smear+: start standard 2HRZE/4HR regimen per MOH. Screen household contacts. Notify as per Public Health Act.',
    keyFactors: ['Cough >2 weeks','Night sweats','Weight loss triad','HIV status'],
    redFlags: ['Haemoptysis','Meningism','Miliary pattern on CXR','Rapid deterioration'],
    urgency: 'Urgent'
  },
  // -- GASTROINTESTINAL --
  'Acute Gastroenteritis': {
    symptoms: ['Diarrhoea','Vomiting','Nausea','Abdominal pain','Fever','Fatigue'],
    icd: 'A09', system: 'Gastrointestinal',
    prevalenceWeight: 0.8,
    guideline: 'WHO ORS Guidelines / NICE NG188 / MOH Kenya Diarrhoea Management',
    section: 'Acute Diarrhoeal Disease',
    treatment: 'Oral rehydration solution (ORS) — MOH Kenya Essential Medicines. Continue feeding (especially in children). Zinc supplementation 10–20mg/day × 10–14 days in children per MOH/WHO. Antibiotics only for bloody diarrhoea, cholera, or specific bacterial culture results. Anti-motility agents not recommended in children.',
    keyFactors: ['Acute onset diarrhoea','Vomiting','Dehydration assessment critical'],
    redFlags: ['Severe dehydration (sunken eyes, reduced skin turgor, shock)','Bloody stool','High fever','Unable to tolerate oral fluids'],
    urgency: 'Routine'
  },
  'Gastritis / Peptic Ulcer Disease': {
    symptoms: ['Abdominal pain','Nausea','Bloating','Loss of appetite','Vomiting'],
    icd: 'K29.7', system: 'Gastrointestinal',
    prevalenceWeight: 0.65,
    guideline: 'ACG PUD Guidelines / NICE CG184 / MOH Kenya STG GI',
    section: 'Peptic Ulcer Disease',
    treatment: 'PPI trial (omeprazole 20mg BD × 4–8 weeks per MOH Kenya STG). Test for H. pylori (stool antigen or urea breath test) and treat if positive: standard triple therapy per MOH Kenya. Discontinue NSAIDs, counsel on alcohol. Endoscopy for alarm features.',
    keyFactors: ['Epigastric pain','Meal-related symptoms','NSAID use','H. pylori exposure'],
    redFlags: ['Haematemesis','Melaena','Dysphagia','Unexplained weight loss','Anaemia'],
    urgency: 'Routine'
  },
  'Appendicitis (Screening)': {
    symptoms: ['Abdominal pain','Fever','Nausea','Vomiting','Loss of appetite'],
    icd: 'K37', system: 'Gastrointestinal',
    prevalenceWeight: 0.4,
    guideline: 'WSES Appendicitis Guidelines / MOH Kenya Surgical Referral Protocol',
    section: 'Acute Appendicitis — Emergency Referral',
    treatment: 'EMERGENCY SURGICAL REFERRAL — do not manage in outpatient setting. Characteristic RIF pain (migration from periumbilical), rebound tenderness, guarding, Rovsing\'s sign. Nil by mouth. IV access. Urgent surgical assessment and imaging per referral centre.',
    keyFactors: ['RIF pain migration','Rebound tenderness','Low-grade fever','Anorexia'],
    redFlags: ['Peritonism','Rigidity','Septic shock','Perforation signs'],
    urgency: 'Emergency'
  },
  // -- GENITOURINARY --
  'Urinary Tract Infection': {
    symptoms: ['Dysuria','Increased urinary frequency','Abdominal pain','Fever','Flank pain'],
    icd: 'N39.0', system: 'Genitourinary',
    prevalenceWeight: 0.75,
    guideline: 'IDSA UTI Guidelines / NICE NG109 / MOH Kenya STG Urinary',
    section: 'Uncomplicated UTI',
    treatment: 'Lower UTI (cystitis): Nitrofurantoin 100mg BD × 5 days (first-line per NICE and MOH Kenya where available) or Trimethoprim 200mg BD × 7 days. Culture before antibiotics in complicated/recurrent cases. Pyelonephritis (flank pain + fever): ciprofloxacin or co-amoxiclav × 7–14 days, consider admission.',
    keyFactors: ['Dysuria triad','Urinalysis positive for nitrites/leukocytes','Female predominance'],
    redFlags: ['High fever','Flank pain (pyelonephritis)','Sepsis signs','Pregnancy','Obstruction'],
    urgency: 'Routine'
  },
  // -- CARDIOVASCULAR --
  'Hypertension': {
    symptoms: ['Headache','Dizziness','Fatigue','Palpitations'],
    icd: 'I10', system: 'Cardiovascular',
    prevalenceWeight: 0.7,
    guideline: 'WHO/ISH Hypertension Guidelines 2020 / MOH Kenya Hypertension Protocol',
    section: 'Essential Hypertension',
    treatment: 'Confirm on ≥2 readings on ≥2 occasions. MOH Kenya first-line: Amlodipine 5mg OD (preferred in African patients per ASCOT evidence). Add Enalapril if needed. Lifestyle modification: DASH diet, reduce sodium, exercise, weight management, alcohol reduction. Target <130/80 for high-risk, <140/90 for low-risk per MOH Kenya.',
    keyFactors: ['Elevated BP on repeat readings','Age >40','Family history','Obesity'],
    redFlags: ['BP >180/120 with symptoms','Papilloedema','Chest pain','Focal neurology'],
    urgency: 'Routine'
  },
  'Acute Coronary Syndrome (Screening)': {
    symptoms: ['Chest pain','Shortness of breath','Sweating','Palpitations','Dizziness','Fatigue'],
    icd: 'I24.9', system: 'Cardiovascular',
    prevalenceWeight: 0.35,
    guideline: 'ESC ACS Guidelines 2023 / AHA/ACC NSTEMI / MOH Kenya Cardiac Referral',
    section: 'ACS — Emergency Referral',
    treatment: 'EMERGENCY: Immediate ECG (within 10 min). Aspirin 300mg loading dose (MOH Kenya STG). Sublingual GTN if BP allows. Oxygen if SpO₂ <94%. Urgent hospital transfer for troponin, ECG monitoring, and revascularisation assessment. Do not delay transfer for further workup in outpatient setting.',
    keyFactors: ['Central chest pain','Radiation to arm/jaw','Diaphoresis','Risk factors'],
    redFlags: ['Ongoing chest pain >20 min','Haemodynamic instability','ST changes on ECG','New LBBB'],
    urgency: 'Emergency'
  },
  'Heart Failure (Screening)': {
    symptoms: ['Shortness of breath','Fatigue','Swelling / oedema','Palpitations','Weight gain'],
    icd: 'I50.9', system: 'Cardiovascular',
    prevalenceWeight: 0.4,
    guideline: 'ESC Heart Failure Guidelines 2021 / MOH Kenya Cardiac Guidelines',
    section: 'Heart Failure — Referral',
    treatment: 'This is a screening and referral pathway. Request BNP/NT-proBNP and CXR where available. Refer for echocardiography and specialist management. If in acute pulmonary oedema: sit upright, furosemide IV 40mg, oxygen, and urgent hospital transfer. MOH Kenya: diuretic therapy per specialist guidance.',
    keyFactors: ['Orthopnoea','PND','Bilateral ankle oedema','Elevated JVP'],
    redFlags: ['Acute pulmonary oedema','Haemodynamic compromise','SpO₂ <90%','Anasarca'],
    urgency: 'Urgent'
  },
  // -- ENDOCRINE --
  'Type 2 Diabetes Mellitus': {
    symptoms: ['Polyuria','Polydipsia','Weight loss','Fatigue','Blurred vision','Increased urinary frequency'],
    icd: 'E11.9', system: 'Endocrine',
    prevalenceWeight: 0.65,
    guideline: 'WHO Diabetes Guidelines / ADA Standards 2024 / MOH Kenya Diabetes Protocol',
    section: 'Type 2 DM Diagnosis and Management',
    treatment: 'Diagnose per WHO: FPG ≥7.0mmol/L or 2h PG ≥11.1mmol/L or HbA1c ≥48mmol/mol. MOH Kenya first-line: Metformin 500mg BD (uptitrate). Add glibenclamide or insulin if targets unmet per MOH STG. Monitor HbA1c 3-monthly. Screen for complications: nephropathy (urine ACR), retinopathy, neuropathy, foot care.',
    keyFactors: ['Classic triad','BMI/obesity','Family history','Ethnicity risk'],
    redFlags: ['DKA features (vomiting + ketosis)','Hypoglycaemia','Severe hyperglycaemia'],
    urgency: 'Routine'
  },
  'Diabetic Ketoacidosis (Screening)': {
    symptoms: ['Polyuria','Polydipsia','Vomiting','Abdominal pain','Fatigue','Altered mental status','Weight loss'],
    icd: 'E11.10', system: 'Endocrine',
    prevalenceWeight: 0.3,
    guideline: 'ISPAD/ADA DKA Guidelines / MOH Kenya Emergency DM Protocol',
    section: 'DKA — Emergency Management',
    treatment: 'MEDICAL EMERGENCY. Immediate IV access, bloods (glucose, U&E, blood gas, ketones), IV fluid resuscitation per weight. Fixed-rate insulin infusion. K+ replacement guided by results. Continuous monitoring. Refer to medical ward immediately — not for outpatient management.',
    keyFactors: ['Known T1DM or new-onset DM','Vomiting','Kussmaul breathing','Ketotic breath'],
    redFlags: ['Reduced GCS','Severe dehydration','K+ derangement','pH <7.3'],
    urgency: 'Emergency'
  },
  'Thyroid Dysfunction': {
    symptoms: ['Fatigue','Weight gain','Weight loss','Palpitations','Sweating','Anxiety','Insomnia'],
    icd: 'E06.9', system: 'Endocrine',
    prevalenceWeight: 0.5,
    guideline: 'ATA/ETA Thyroid Guidelines / MOH Kenya Endocrine STG',
    section: 'Hypothyroidism and Hyperthyroidism',
    treatment: 'TSH + free T4 to differentiate. Hypothyroidism: Levothyroxine starting 25–50mcg OD, adjust by TSH. MOH Kenya: thyroxine on Essential Medicines List. Hyperthyroidism: propranolol for symptom control; refer for carbimazole or radioiodine. Thyroid storm: emergency hospital admission.',
    keyFactors: ['TSH abnormality','Goitre','Female sex','Family history'],
    redFlags: ['Thyroid storm (fever + tachycardia + altered consciousness)','Myxoedema coma'],
    urgency: 'Routine'
  },
  // -- NEUROLOGICAL --
  'Migraine': {
    symptoms: ['Headache','Nausea','Vomiting','Photophobia','Fatigue','Vision changes'],
    icd: 'G43.909', system: 'Neurological',
    prevalenceWeight: 0.65,
    guideline: 'ICHD-3 / NICE NG150 / MOH Kenya Neurology Guidance',
    section: 'Migraine Diagnosis and Treatment',
    treatment: 'Acute: NSAID (ibuprofen 400–600mg or aspirin 900mg) + antiemetic (metoclopramide 10mg) as first-line per NICE. Triptans (sumatriptan) for moderate-severe or NSAID failure. MOH Kenya: paracetamol and metoclopramide as first available agents. Prophylaxis if >4/month: propranolol or amitriptyline.',
    keyFactors: ['Unilateral throbbing pain','Photophobia/phonophobia','Nausea','Aura (if present)','Recurring pattern'],
    redFlags: ['Thunderclap onset','Fever + headache + neck stiffness','New focal neurology','Worst headache of life','Papilloedema'],
    urgency: 'Routine'
  },
  'Tension-Type Headache': {
    symptoms: ['Headache','Fatigue','Neck stiffness'],
    icd: 'G44.209', system: 'Neurological',
    prevalenceWeight: 0.8,
    guideline: 'ICHD-3 / NICE Headache Guideline / MOH Kenya Primary Care',
    section: 'Tension Headache',
    treatment: 'Simple analgesia: paracetamol 1g or ibuprofen 400mg. Identify and address trigger factors (stress, posture, dehydration, sleep). Avoid analgesia overuse (>15 days/month). Amitriptyline for chronic tension-type headache prophylaxis. Education and reassurance.',
    keyFactors: ['Bilateral pressing quality','No nausea','No photophobia','Stress association'],
    redFlags: ['Sudden onset','Fever','Focal neurology','Papilloedema','Progressive worsening'],
    urgency: 'Routine'
  },
  'Meningitis (Screening)': {
    symptoms: ['Fever','Neck stiffness','Headache','Photophobia','Altered mental status','Vomiting'],
    icd: 'G03.9', system: 'Neurological',
    prevalenceWeight: 0.25,
    guideline: 'IDSA Meningitis Guidelines / WHO Meningitis Protocol / MOH Kenya Emergency',
    section: 'Bacterial Meningitis — Emergency',
    treatment: 'MEDICAL EMERGENCY — do not delay. Immediate IV antibiotics (ceftriaxone 2g IV per MOH Kenya STG) before LP if LP will be delayed. Dexamethasone 0.15mg/kg if bacterial meningitis suspected. Urgent hospital transfer. Blood cultures before antibiotics if possible but do not delay treatment.',
    keyFactors: ['Classic triad: fever + neck stiffness + altered consciousness','Meningism on examination'],
    redFlags: ['Petechial/purpuric rash (meningococcal sepsis)','Reduced GCS','Focal neurology','Papilloedema'],
    urgency: 'Emergency'
  },
  'Stroke (Screening)': {
    symptoms: ['Focal weakness','Altered mental status','Headache','Vision changes','Dizziness'],
    icd: 'I64', system: 'Neurological',
    prevalenceWeight: 0.3,
    guideline: 'AHA/ASA Stroke Guidelines 2021 / MOH Kenya Stroke Protocol',
    section: 'Acute Stroke — Emergency Referral',
    treatment: 'EMERGENCY: Apply FAST (Face, Arm, Speech, Time). Note exact symptom onset time — critical for thrombolysis window. Nil by mouth (aspiration risk). Do not give antihypertensives unless BP >220/120. Immediate emergency transfer to stroke-capable centre. Aspirin 300mg only after haemorrhagic stroke excluded.',
    keyFactors: ['Sudden onset','Focal neurological deficit','Vascular risk factors','Onset time'],
    redFlags: ['All stroke features are red flags — immediate emergency response required'],
    urgency: 'Emergency'
  },
  // -- DERMATOLOGIC --
  'Cellulitis': {
    symptoms: ['Skin redness','Swelling / oedema','Fever','Fatigue'],
    icd: 'L03.90', system: 'Dermatologic',
    prevalenceWeight: 0.55,
    guideline: 'IDSA SSTI Guidelines / NICE NG141 / MOH Kenya Dermatology STG',
    section: 'Non-purulent Cellulitis',
    treatment: 'Mark erythema border to monitor progression. MOH Kenya first-line: Amoxicillin-clavulanate or cloxacillin for staphylococcal cover. Mild-moderate, localised: oral antibiotics × 5–7 days. Admit for IV antibiotics if systemic sepsis, rapid spread, facial, or periorbital involvement. Elevate affected limb.',
    keyFactors: ['Warm erythema','Non-pitting oedema','Skin breach (portal of entry)','Unilateral'],
    redFlags: ['Rapidly spreading erythema','Systemic sepsis','Crepitus (necrotising fasciitis)','Facial involvement'],
    urgency: 'Routine'
  },
  'Allergic Rhinitis': {
    symptoms: ['Runny nose','Nasal congestion','Itching','Sneezing','Fatigue','Ear pain'],
    icd: 'J30.9', system: 'Allergic / Immunologic',
    prevalenceWeight: 0.65,
    guideline: 'ARIA 2020 Guidelines / WAO / MOH Kenya Allergy Management',
    section: 'Allergic Rhinitis',
    treatment: 'Allergen avoidance. Mild intermittent: oral antihistamine (loratadine 10mg OD — on MOH Kenya Essential Medicines List). Moderate-severe or persistent: intranasal corticosteroid (beclomethasone or fluticasone) as first-line. Saline nasal irrigation adjunct. Monitor for asthma comorbidity.',
    keyFactors: ['Seasonal or perennial pattern','Clear rhinorrhoea','Sneezing','Conjunctival involvement'],
    redFlags: ['Unilateral symptoms','Anosmia','Purulent discharge','Periorbital oedema'],
    urgency: 'Routine'
  },
  'Anaphylaxis (Screening)': {
    symptoms: ['Rash','Itching','Shortness of breath','Swelling / oedema','Dizziness','Chest pain'],
    icd: 'T78.2', system: 'Allergic / Immunologic',
    prevalenceWeight: 0.2,
    guideline: 'WAO Anaphylaxis Guidelines / NICE CG134 / MOH Kenya Emergency Protocol',
    section: 'Anaphylaxis — Emergency',
    treatment: 'EMERGENCY: IM Adrenaline (Epinephrine) 0.5mg (1:1000) into anterolateral thigh — do not delay. Lay flat with legs raised (unless dyspnoeic). Call for emergency backup. O₂ high-flow. IV fluid bolus for hypotension. Second IM adrenaline after 5 min if inadequate response. Chlorpheniramine and hydrocortisone are adjuncts only — not first-line.',
    keyFactors: ['Rapid onset after trigger (food, drug, insect)','Multi-system involvement'],
    redFlags: ['Throat tightness / stridor','Hypotension','Loss of consciousness','All features are red flags'],
    urgency: 'Emergency'
  },
  // -- MATERNAL --
  'Pre-eclampsia (Screening)': {
    symptoms: ['Headache','Vision changes','Swelling / oedema','Abdominal pain'],
    icd: 'O14.9', system: 'Maternal Health',
    prevalenceWeight: 0.3,
    guideline: 'ACOG Practice Bulletin / WHO ANC Guidelines / MOH Kenya Safe Motherhood',
    section: 'Pre-eclampsia — Emergency Referral',
    treatment: 'EMERGENCY: Check BP immediately — pre-eclampsia if BP ≥140/90 + proteinuria in pregnancy ≥20 weeks. Lay on left side. MOH Kenya: IV or IM magnesium sulphate for seizure prophylaxis/eclampsia treatment (loading dose 4g IV). Immediate obstetric referral — delivery may be required. Antihypertensive if BP ≥160/110.',
    keyFactors: ['Hypertension in pregnancy','Proteinuria','Oedema','Epigastric pain'],
    redFlags: ['Seizures (eclampsia)','BP >160/110','HELLP syndrome','Fetal compromise'],
    urgency: 'Emergency'
  },
  // -- MENTAL HEALTH --
  'Depression / Anxiety (Screening)': {
    symptoms: ['Low mood','Fatigue','Insomnia','Anhedonia','Loss of appetite','Anxiety','Headache'],
    icd: 'F32.9', system: 'Mental Health',
    prevalenceWeight: 0.55,
    guideline: 'WHO mhGAP Intervention Guide / NICE NG222 / MOH Kenya Mental Health Policy',
    section: 'Depression — Screening and Referral',
    treatment: 'Screen with PHQ-9 (depression) and GAD-7 (anxiety) per mhGAP. Always ask directly and sensitively about self-harm. Mild: guided self-help, physical activity, sleep hygiene. Moderate-severe: SSRI (fluoxetine 20mg OD — MOH Kenya STG) + structured psychological support. Refer to mental health services. Community health worker linkage per MOH Kenya.',
    keyFactors: ['PHQ-9 score','Duration >2 weeks','Functional impairment','Self-harm risk'],
    redFlags: ['Active suicidal ideation','Self-harm','Psychosis','Severe self-neglect'],
    urgency: 'Routine'
  }
};

// ── GUIDELINES (International + MOH Kenya) ──
const GUIDELINES = [
  {
    id: 'infectious', icon: '&#129440;', title: 'Infectious & Febrile Illness',
    tag: 'WHO · MOH Kenya', short: 'Malaria, TB, dengue, typhoid, influenza, COVID-19 — combining international protocols with MOH Kenya national standards.',
    content: `
      <h4>General Principle</h4>
      <p>Confirm with a diagnostic test (malaria RDT, blood culture, PCR, GeneXpert) before disease-specific therapy wherever testing is available. Empiric treatment is reserved for resource-limited settings or severe presentations. MOH Kenya mandates test-and-treat for malaria.</p>
      <h4>Malaria (MOH Kenya 2019 + WHO 2022)</h4>
      <p>First-line uncomplicated: Artemether-Lumefantrine (AL) per MOH Kenya national ACT policy. Severe malaria: IV Artesunate — administer pre-referral rectal artesunate if IV unavailable. Report all confirmed cases to DHIS2.</p>
      <h4>Tuberculosis (MOH Kenya NTP)</h4>
      <p>Refer all TB suspects to diagnostic unit. Xpert MTB/RIF is first-line diagnostic. Standard 2HRZE/4HR regimen for drug-sensitive TB. Treat all cases as notifiable disease. Screen household contacts. Integrate HIV testing.</p>
      <h4>Dengue / Typhoid / Influenza</h4>
      <p>Dengue: supportive, no NSAIDs. Typhoid: azithromycin first-line per MOH Kenya STG. Influenza: oseltamivir for high-risk patients within 48h. COVID-19: follow current MOH Kenya national protocol.</p>
    `
  },
  {
    id: 'respiratory', icon: '&#129749;', title: 'Respiratory Conditions',
    tag: 'NICE · GOLD · GINA · MOH Kenya', short: 'URTI, pneumonia, asthma, COPD — severity-based escalation per national and international guidance.',
    content: `
      <h4>URTI (MOH Kenya IMNCI + NICE CG69)</h4>
      <p>Typically viral. No routine antibiotics. MOH Kenya IMNCI classifies severity in children — "very severe disease" criteria mandate immediate referral.</p>
      <h4>Community-Acquired Pneumonia (NICE NG138 + MOH Kenya STG)</h4>
      <p>CURB-65 scoring. MOH Kenya first-line: Amoxicillin or Amoxicillin-Clavulanate depending on severity. Admit if CURB-65 ≥2. Oxygen if SpO₂ <94%.</p>
      <h4>Asthma (GINA 2024 + MOH Kenya)</h4>
      <p>Salbutamol MDI on MOH Kenya Essential Medicines List. Inhaled corticosteroid maintenance. Oral prednisolone for exacerbation per both guidelines.</p>
      <h4>COPD (GOLD 2024 + MOH Kenya)</h4>
      <p>Spirometry-confirmed diagnosis. Bronchodilator therapy. Target SpO₂ 88–92% to avoid hypercapnia. Pulmonary rehabilitation where available.</p>
    `
  },
  {
    id: 'malaria-tb', icon: '&#129538;', title: 'Malaria & TB Protocols',
    tag: 'MOH Kenya National Programmes', short: 'Detailed MOH Kenya National Malaria Programme and National TB Programme protocols.',
    content: `
      <h4>MOH Kenya Malaria Treatment (2019 Guidelines)</h4>
      <p><strong>Uncomplicated malaria (all ages):</strong> Artemether-Lumefantrine (AL) as first-line ACT. Adult dose: 4 tablets at 0, 8, 24, 36, 48, 60 hours. Take with food or fat-containing drink. Artemisinin-Piperaquine as alternative. Quinine + doxycycline for AL treatment failure.</p>
      <p><strong>Severe malaria:</strong> IV Artesunate 2.4mg/kg at 0, 12, 24h then daily. Pre-referral: rectal artesunate 10mg/kg single dose. Switch to oral AL when able to tolerate.</p>
      <p><strong>Malaria in pregnancy:</strong> AL safe in 2nd and 3rd trimester. Quinine + clindamycin in 1st trimester. IPTp-SP at each ANC visit from 13 weeks.</p>
      <h4>MOH Kenya National TB Programme</h4>
      <p><strong>Diagnosis:</strong> Xpert MTB/RIF first-line. Smear microscopy where Xpert unavailable. CXR to assess extent. Mandatory HIV testing.</p>
      <p><strong>Treatment:</strong> Drug-sensitive TB: 2HRZE/4HR (Isoniazid, Rifampicin, Pyrazinamide, Ethambutol). Weight-based dosing per NTP chart. DOTS (Directly Observed Therapy) mandatory. Register in TIBU system.</p>
      <p><strong>Contact tracing:</strong> Screen all household contacts. Provide IPT (Isoniazid Preventive Therapy) to eligible contacts. Link to NHIF for treatment support.</p>
    `
  },
  {
    id: 'cardio', icon: '&#10084;&#65039;', title: 'Cardiovascular Conditions',
    tag: 'WHO · ISH · ESC · MOH Kenya', short: 'Hypertension management using MOH Kenya and international protocols, plus ACS and heart failure screening.',
    content: `
      <h4>Hypertension (MOH Kenya Protocol + WHO/ISH 2020)</h4>
      <p>MOH Kenya preferred first-line in African patients: Amlodipine 5–10mg OD (superior BP reduction in this population per ASCOT-BPLA). Add Enalapril 5–20mg OD if needed. Hydrochlorothiazide for resistant cases. Target BP <140/90 (standard risk) or <130/80 (high-risk/diabetic). Annual UPCR, renal function, and fundoscopy.</p>
      <h4>ACS Recognition (ESC 2023 + MOH Kenya Referral)</h4>
      <p>Immediate ECG. Loading aspirin 300mg. Refer urgently — reperfusion window critical. MOH Kenya: document time of onset for thrombolysis eligibility at referral centre.</p>
      <h4>Heart Failure (ESC 2021)</h4>
      <p>Specialist-managed. Outpatient role: symptom recognition, diuretic monitoring, daily weight, medication adherence support.</p>
    `
  },
  {
    id: 'endocrine', icon: '&#129767;', title: 'Endocrine & Metabolic',
    tag: 'WHO · ADA · MOH Kenya', short: 'Diabetes, thyroid, and metabolic conditions per MOH Kenya Standard Treatment Guidelines.',
    content: `
      <h4>Type 2 Diabetes (MOH Kenya STG + ADA 2024)</h4>
      <p>MOH Kenya diagnostic criteria: FPG ≥7.0mmol/L, 2h PG ≥11.1mmol/L, or HbA1c ≥48mmol/mol. First-line: Metformin 500mg BD (on Essential Medicines List). Add Glibenclamide 2.5–5mg BD or Insulin per MOH Kenya if target unmet. Monitor HbA1c 3–6 monthly. Annual foot exam, urine ACR, and fundoscopy mandatory.</p>
      <h4>DKA (ISPAD/ADA + MOH Kenya Emergency)</h4>
      <p>Medical emergency. IV fluids, fixed-rate insulin, K+ replacement per blood results. Immediate ward referral. Do not discharge from outpatient setting.</p>
      <h4>Thyroid (ATA + MOH Kenya)</h4>
      <p>Thyroxine on MOH Kenya Essential Medicines List. Hypothyroidism: levothyroxine started at low dose, uptitrated by TSH. Hyperthyroidism: specialist referral for definitive management.</p>
    `
  },
  {
    id: 'neuro', icon: '&#129504;', title: 'Neurological Conditions',
    tag: 'ICHD-3 · WHO · AHA · MOH Kenya', short: 'Headache protocols and emergency neurological screening per international and MOH Kenya guidance.',
    content: `
      <h4>Headache (ICHD-3 + NICE NG150 + MOH Kenya)</h4>
      <p>Primary headaches: differentiate migraine from tension-type. MOH Kenya first-line: paracetamol or ibuprofen + metoclopramide. Avoid analgesia overuse. Refer for specialist review if >4 migraine days/month or red flags present.</p>
      <h4>Meningitis (IDSA + MOH Kenya STG)</h4>
      <p>MOH Kenya: Ceftriaxone 2g IV STAT before LP if LP delayed. Dexamethasone IV adjunct. Emergency referral to Level 4/5 facility mandatory.</p>
      <h4>Stroke (AHA/ASA 2021 + MOH Kenya)</h4>
      <p>FAST assessment. Note precise onset time — 4.5-hour thrombolysis window. MOH Kenya: map to nearest stroke-capable unit (KNH Neurology). Aspirin 300mg only after haemorrhage excluded by CT.</p>
    `
  },
  {
    id: 'maternal-mh', icon: '&#129489;', title: 'Maternal & Mental Health',
    tag: 'ACOG · WHO · MOH Kenya · mhGAP', short: 'Safe motherhood protocols and mental health screening per MOH Kenya and WHO mhGAP.',
    content: `
      <h4>Pre-eclampsia (MOH Kenya Safe Motherhood + ACOG)</h4>
      <p>MOH Kenya: Magnesium sulphate is the standard anticonvulsant for eclampsia prevention and treatment. Loading dose: 4g IV over 20 minutes, then 1g/hour maintenance. Antihypertensive: hydralazine IV or labetalol IV for BP ≥160/110. Deliver promptly if ≥37 weeks or maternal/fetal compromise. All facilities must stock MgSO4 per MOH policy.</p>
      <h4>ANC Integration</h4>
      <p>MOH Kenya: 8-contact ANC model. BP at every visit. IPTp-SP from 13 weeks. Screen for GDM at 24–28 weeks. Mental health screening integrated into ANC.</p>
      <h4>Mental Health (mhGAP + MOH Kenya Mental Health Policy 2021)</h4>
      <p>PHQ-9 and GAD-7 validated for use in Kenya. MOH Kenya: Fluoxetine 20mg OD on Essential Medicines List for depression. Community health worker (CHW) linkage per UHC model. Refer to Level 4 facility for specialist mental health services. Always assess and document self-harm risk.</p>
    `
  },
  {
    id: 'gi-allergy', icon: '&#127818;', title: 'GI, Urinary & Allergy',
    tag: 'WHO · NICE · IDSA · ARIA · MOH Kenya', short: 'Diarrhoeal disease, UTI, and allergic conditions per national and international guidelines.',
    content: `
      <h4>Diarrhoeal Disease (MOH Kenya + WHO)</h4>
      <p>ORS is first-line per MOH Kenya Essential Medicines List. Zinc supplementation 10–20mg/day × 10–14 days in children under 5 (MOH Kenya/WHO). Antibiotics only for specific indications: bloody diarrhoea, cholera, persistent diarrhoea with suspected bacterial aetiology. Cotrimoxazole for shigella per MOH Kenya.</p>
      <h4>UTI (MOH Kenya STG + IDSA)</h4>
      <p>MOH Kenya first-line: Nitrofurantoin or Trimethoprim for uncomplicated lower UTI. Ciprofloxacin for pyelonephritis (if GFR adequate). Culture-guided therapy for recurrent or complicated UTI. Pregnancy: treat immediately regardless of symptoms.</p>
      <h4>Allergic Rhinitis (ARIA 2020 + MOH Kenya)</h4>
      <p>Loratadine 10mg OD (MOH Kenya EML). Intranasal beclomethasone or fluticasone for persistent symptoms. Saline irrigation adjunct.</p>
    `
  }
];

// ── APP STATE ──
const S = {
  encounters: [], queue: [], users: [],
  currentEnc: null, currentRec: null,
  fbRating: null,
  providerName: 'Healthcare Provider',
  providerDept: 'Outpatient Department',
  providerRole: 'user',
  starRating: 4,
  charts: {}
};

// ── INIT ──
document.addEventListener('DOMContentLoaded', () => {
  const session = getSession();
  if (!session) { window.location.href = 'login.html'; return; }

  S.providerName = session.name || 'Healthcare Provider';
  S.providerDept = session.department || 'Outpatient Department';
  S.providerRole = session.role || 'user';

  applyProviderToUI();
  renderChips();
  renderGuides();
  renderConditionGrid();
  renderQueue();
  renderRecent();
  initStars();
  initModalClosers();
  initMenus();
  initActionButtons();
  initSidebarNav();
  initUserManagement();
  updateDashboard();

  // Clock
  updateTime();
  setInterval(updateTime, 1000);

  // Queue date
  const el = document.getElementById('currentDate');
  if (el) el.textContent = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  // Hamburger
  const ham = document.getElementById('hamburger');
  if (ham) ham.addEventListener('click', () => document.getElementById('sidebar').classList.toggle('open'));
});

// ── PROVIDER UI ──
function applyProviderToUI() {
  const initials = S.providerName.split(' ').map(w => w[0]).join('').substring(0, 2).toUpperCase() || 'AU';
  const isAdmin = S.providerRole === 'admin';

  ['sidebarAvatar', 'topbarAvatar', 'udropAvatar'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.textContent = initials;
  });
  const sn = document.getElementById('sidebarName'); if (sn) sn.textContent = S.providerName;
  const sr = document.getElementById('sidebarRole'); if (sr) sr.textContent = S.providerDept;
  const tn = document.getElementById('topbarName'); if (tn) tn.textContent = S.providerName;
  const un = document.getElementById('udropName'); if (un) un.textContent = S.providerName;
  const ur = document.getElementById('udropRole'); if (ur) ur.textContent = (isAdmin ? 'Administrator · ' : '') + S.providerDept;

  const usersNav = document.getElementById('navUsersBtn');
  if (usersNav) usersNav.style.display = isAdmin ? '' : 'none';
}

// ── TIME ──
function updateTime() {
  const el = document.getElementById('currentTime');
  if (el) el.textContent = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
}

// ── NAV ──
function nav(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  const target = document.getElementById('screen-' + id);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-item').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.screen === id);
  });

  const titles = {
    dashboard: 'Dashboard', encounter: 'New Encounter', rec: 'Recommendations',
    queue: 'Patient Queue', recent: 'Recent Cases', guidelines: 'Guidelines',
    users: 'User Management', eval: 'Evaluation', help: 'Help & About'
  };
  const tt = document.getElementById('topbarTitle');
  if (tt) tt.textContent = titles[id] || id;

  document.getElementById('main').scrollTo(0, 0);

  if (id === 'dashboard') updateDashboard();
}

function initSidebarNav() {
  document.querySelectorAll('.nav-item[data-screen]').forEach(btn => {
    btn.addEventListener('click', () => {
      nav(btn.dataset.screen);
      document.getElementById('sidebar').classList.remove('open');
    });
  });
}

// ── SYMPTOM CHIPS ──
function renderChips() {
  const grid = document.getElementById('chipGrid');
  grid.innerHTML = '';
  SYMPTOMS.forEach(sym => {
    const c = document.createElement('button');
    c.className = 'chip'; c.textContent = sym; c.type = 'button';
    c.addEventListener('click', () => {
      c.classList.toggle('on');
      hideFieldError('symptomsError');
    });
    c.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); c.click(); } });
    grid.appendChild(c);
  });
}

function filterChips() {
  const q = document.getElementById('symptomSearch').value.toLowerCase();
  document.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('chip-hidden', !c.textContent.toLowerCase().includes(q));
  });
}

function getSelectedChips() {
  return [...document.querySelectorAll('.chip.on')].map(c => c.textContent);
}

function addChip() {
  showConfirm({
    title: 'Add Custom Symptom',
    body: 'Enter a symptom not in the standard list:',
    placeholder: 'e.g. Haemoptysis, Chest tightness',
    confirmLabel: 'Add',
    onConfirm: (val) => {
      const v = val.trim();
      if (!v) { toast('Enter a symptom name.', 'error'); return false; }
      if (v.length > 60) { toast('Keep the symptom name under 60 characters.', 'error'); return false; }
      const grid = document.getElementById('chipGrid');
      const c = document.createElement('button');
      c.className = 'chip on'; c.textContent = v; c.type = 'button';
      c.addEventListener('click', () => c.classList.toggle('on'));
      grid.appendChild(c);
      toast('Custom symptom added: ' + v, 'success');
    }
  });
}

// ── VITALS CHECK ──
function checkVitals() {
  const temp = parseFloat(document.getElementById('temperature').value);
  const bp = document.getElementById('bloodPressure').value;
  const pulse = parseInt(document.getElementById('pulse').value);
  const spo2 = parseInt(document.getElementById('spo2').value);
  const rr = parseInt(document.getElementById('rr').value);
  const gcs = parseInt(document.getElementById('gcs').value);

  const alerts = [];
  let level = '';

  if (!isNaN(temp)) {
    if (temp >= 39.5) { alerts.push(`High fever: ${temp}°C`); level = 'danger'; }
    else if (temp >= 38) { alerts.push(`Fever: ${temp}°C`); if (!level) level = 'warning'; }
    else if (temp < 35.5) { alerts.push(`Hypothermia: ${temp}°C`); level = 'danger'; }
  }
  if (!isNaN(spo2) && spo2 < 92) { alerts.push(`SpO₂ low: ${spo2}%`); level = 'danger'; }
  else if (!isNaN(spo2) && spo2 < 95) { alerts.push(`SpO₂ borderline: ${spo2}%`); if (!level) level = 'warning'; }
  if (!isNaN(pulse)) {
    if (pulse > 130) { alerts.push(`Tachycardia: ${pulse} bpm`); level = 'danger'; }
    else if (pulse < 50) { alerts.push(`Bradycardia: ${pulse} bpm`); level = 'danger'; }
  }
  if (!isNaN(rr) && rr > 25) { alerts.push(`Tachypnoea: ${rr}/min`); level = 'danger'; }
  if (!isNaN(gcs) && gcs < 13) { alerts.push(`Reduced GCS: ${gcs}`); level = 'danger'; }
  if (bp) {
    const m = bp.match(/(\d+)\/(\d+)/);
    if (m) {
      const sys = parseInt(m[1]), dia = parseInt(m[2]);
      if (sys >= 180 || dia >= 120) { alerts.push(`Hypertensive crisis: ${bp}`); level = 'danger'; }
      else if (sys >= 160) { alerts.push(`Hypertension stage 2: ${bp}`); if (!level) level = 'warning'; }
      else if (sys < 90) { alerts.push(`Hypotension: ${bp}`); level = 'danger'; }
    }
  }

  const box = document.getElementById('vitalsAlert');
  if (alerts.length) {
    box.style.display = ''; box.className = `vitals-alert ${level}`;
    box.textContent = (level === 'danger' ? 'ALERT: ' : 'NOTE: ') + alerts.join(' · ');
  } else {
    box.style.display = 'none';
  }
}

// ── DEMO / CLEAR ──
function loadDemo() {
  document.getElementById('ageBand').value = 'Adult (18–44 years)';
  document.getElementById('sex').value = 'Male';
  document.getElementById('weight').value = '72';
  document.getElementById('temperature').value = '38.9';
  document.getElementById('bloodPressure').value = '118/76';
  document.getElementById('pulse').value = '102';
  document.getElementById('spo2').value = '97';
  document.getElementById('rr').value = '20';
  document.getElementById('gcs').value = '15';
  document.getElementById('medHistory').value = 'No significant past medical history. No regular medications.';
  document.getElementById('labResults').value = 'Malaria RDT: Pending. Hb 11.2 g/dL.';
  document.getElementById('duration').value = '1–3 days';
  document.getElementById('onset').value = 'Rapid (1–24h)';
  document.getElementById('severity').value = '4–6 (Moderate)';
  document.getElementById('travel').value = 'Lives in a malaria-endemic region';
  document.querySelectorAll('.chip').forEach(c => {
    c.classList.toggle('on', ['Fever','Chills','Headache','Muscle aches','Fatigue','Nausea'].includes(c.textContent));
  });
  checkVitals();
  toast('Demo patient data loaded.', 'info');
}

function clearForm() {
  ['ageBand','sex','weight','temperature','bloodPressure','pulse','spo2','rr','gcs',
   'medHistory','labResults','duration','onset','severity','travel','symptomSearch'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.querySelectorAll('.chip').forEach(c => c.classList.remove('on', 'chip-hidden'));
  document.getElementById('vitalsAlert').style.display = 'none';
  hideFieldError('symptomsError');
}

// ── VITAL STRIP ──
function buildVitalStrip(enc) {
  const pills = [
    { label: 'Temp', val: enc.temperature ? enc.temperature + '°C' : '—', flag: parseFloat(enc.temperature) >= 38 ? (parseFloat(enc.temperature) >= 39.5 ? 'flag-red' : 'flag-amber') : '' },
    { label: 'BP', val: enc.bloodPressure || '—', flag: (() => { const m = (enc.bloodPressure || '').match(/(\d+)/); return m && parseInt(m[1]) >= 180 ? 'flag-red' : m && parseInt(m[1]) >= 160 ? 'flag-amber' : ''; })() },
    { label: 'Pulse', val: enc.pulse ? enc.pulse + ' bpm' : '—', flag: !isNaN(enc.pulse) && (enc.pulse > 130 || enc.pulse < 50) ? 'flag-red' : '' },
    { label: 'SpO₂', val: enc.spo2 ? enc.spo2 + '%' : '—', flag: !isNaN(enc.spo2) && enc.spo2 < 92 ? 'flag-red' : !isNaN(enc.spo2) && enc.spo2 < 95 ? 'flag-amber' : '' },
    { label: 'RR', val: enc.rr ? enc.rr + '/min' : '—', flag: !isNaN(enc.rr) && enc.rr > 25 ? 'flag-red' : '' },
    { label: 'GCS', val: enc.gcs || '—', flag: !isNaN(enc.gcs) && enc.gcs < 13 ? 'flag-red' : '' },
  ];
  return `<div class="vital-strip">${pills.map(p => `<div class="vital-pill ${p.flag}"><span class="vp-label">${p.label}</span><span class="vp-val">${p.val}</span></div>`).join('')}</div>`;
}

// ── ANALYZE ──
async function analyze() {
  const symptoms = getSelectedChips();
  if (symptoms.length === 0) { showFieldError('symptomsError'); toast('Select at least one symptom.', 'error'); return; }
  hideFieldError('symptomsError');

  const enc = {
    id: 'ENC-' + Date.now(),
    timestamp: Date.now(),
    ageBand: document.getElementById('ageBand').value || 'Not specified',
    sex: document.getElementById('sex').value || 'Not specified',
    weight: document.getElementById('weight').value || 'Not recorded',
    pregnancy: document.getElementById('pregnancy').value || 'N/A',
    temperature: document.getElementById('temperature').value || 'Not recorded',
    bloodPressure: document.getElementById('bloodPressure').value || 'Not recorded',
    pulse: document.getElementById('pulse').value || '',
    spo2: document.getElementById('spo2').value || '',
    rr: document.getElementById('rr').value || '',
    gcs: document.getElementById('gcs').value || '',
    symptoms,
    medHistory: document.getElementById('medHistory').value || 'None reported',
    labResults: document.getElementById('labResults').value || 'None available',
    duration: document.getElementById('duration').value || 'Not specified',
    onset: document.getElementById('onset').value || 'Not specified',
    severity: document.getElementById('severity').value || 'Not specified',
    travel: document.getElementById('travel').value || 'None reported'
  };

  S.currentEnc = enc;
  nav('rec');

  const badge = document.getElementById('engineBadge');
  const note = document.getElementById('engineNote');
  badge.className = ''; badge.textContent = '';
  note.textContent = 'Generating recommendations…'; note.classList.add('show');
  document.getElementById('recContainer').innerHTML = '<div class="no-recommendations" style="padding:2rem 0">Consulting AI clinical reasoning engine…</div>';
  document.getElementById('xaiBox').style.display = 'none';
  document.getElementById('narrativePanel').style.display = 'none';

  let data;
  try {
    data = await callClaude(buildPrompt(enc));
    badge.className = 'engine-badge ai'; badge.textContent = '⬡ AI-Powered';
    note.textContent = 'Generated by Claude AI with live clinical reasoning against WHO, NICE, MOH Kenya and international guidelines.';
  } catch (err) {
    console.warn('Claude API unavailable, using rule-based engine:', err);
    data = ruleBasedEngine(enc);
    badge.className = 'engine-badge fallback'; badge.textContent = '⬟ Offline Fallback';
    note.textContent = 'AI service unavailable — using offline rule-based engine (symptom-overlap scoring). Connect to AI service for full clinical reasoning.';
  }

  S.encounters.unshift(enc);
  renderRec(data, enc);
  renderRecent();
  updateDashboard();

  document.getElementById('navRecBtn').style.opacity = '1';
}

// ── AI PROMPT (MOH Kenya + International) ──
function buildPrompt(enc) {
  return `You are a clinical decision support assistant deployed at Kenyatta National Hospital, Kenya, and designed for global use. Generate diagnostic recommendations referencing BOTH international clinical guidelines AND MOH Kenya Standard Treatment Guidelines where applicable.

Reference authorities: WHO, NICE, CDC, GOLD, GINA, IDSA, ESC/AHA, ICHD-3, ARIA, WAO, ACOG, ADA, ATA, mhGAP, MOH Kenya STG (current edition), MOH Kenya National Malaria Treatment Guidelines 2019, MOH Kenya National TB Programme, MOH Kenya IMNCI, MOH Kenya Safe Motherhood Protocol.

PATIENT ENCOUNTER:
- ID: ${enc.id} | Age: ${enc.ageBand} | Sex: ${enc.sex} | Weight: ${enc.weight}kg | Pregnancy: ${enc.pregnancy}
- Presenting symptoms: ${enc.symptoms.join(', ')}
- Duration: ${enc.duration} | Onset: ${enc.onset} | Severity: ${enc.severity}
- Temperature: ${enc.temperature}°C | BP: ${enc.bloodPressure} mmHg | Pulse: ${enc.pulse || 'NR'} bpm | SpO₂: ${enc.spo2 || 'NR'}% | RR: ${enc.rr || 'NR'}/min | GCS: ${enc.gcs || 'NR'}
- Medical history: ${enc.medHistory}
- Lab results: ${enc.labResults}
- Travel/exposure: ${enc.travel}

Respond ONLY in valid JSON, no text outside it:
{
  "differentials": [
    {
      "rank": 1,
      "diagnosis": "string",
      "icd": "ICD-10 code",
      "confidence": 85,
      "guideline": "Specific guideline body and document name including MOH Kenya where applicable",
      "section": "Section reference",
      "reasoning": "2-3 sentences explaining why this diagnosis is likely based on the presented data. Reference specific clinical features.",
      "recommended_action": "Specific actionable steps including first-line drug names from MOH Kenya EML where applicable, investigations, and escalation criteria.",
      "matched_features": ["feature1","feature2"],
      "red_flags": ["red flag if present"],
      "urgency": "Routine | Urgent | Emergency"
    }
  ],
  "key_factors": ["factor1","factor2","factor3"],
  "narrative": "2-3 paragraph clinical reasoning narrative in plain English. Mention both international evidence and MOH Kenya protocols where relevant. Suitable for a clinical officer or medical officer.",
  "safety_net": "Clear safety-net advice — specific symptoms or signs requiring immediate escalation",
  "disclaimer": "Brief AI decision-support disclaimer"
}
Provide 3-4 differentials ranked by likelihood. Flag emergencies prominently.`;
}

// ── LIVE AI CALL ──
async function callClaude(prompt) {
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 2000,
      messages: [{ role: 'user', content: prompt }]
    })
  });
  if (!response.ok) throw new Error('API ' + response.status);
  const data = await response.json();
  const text = data.content.map(i => i.text || '').join('');
  const clean = text.replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  return JSON.parse(clean);
}

// ── RULE-BASED ENGINE (offline fallback) ──
// confidence = matchRatio*0.45 + countFactor*0.40 + prevalenceWeight*0.10*matchRatio + redFlagBonus*0.02
function ruleBasedEngine(enc) {
  const patientSymptoms = enc.symptoms;
  const scored = [];
  for (const [name, d] of Object.entries(DISEASE_DATABASE)) {
    const matched = d.symptoms.filter(s => patientSymptoms.includes(s));
    const matchRatio = matched.length / d.symptoms.length;
    if (matchRatio < 0.25 || matched.length === 0) continue;
    const countFactor = Math.min(matched.length / 5, 1);
    const redFlagsPresent = d.redFlags.filter(f => patientSymptoms.includes(f));
    let conf = (matchRatio * 0.45) + (countFactor * 0.40) + (d.prevalenceWeight * 0.10 * matchRatio) + (redFlagsPresent.length * 0.02);
    conf = Math.max(0, Math.min(1, conf));
    scored.push({
      diagnosis: name, icd: d.icd, confidence: Math.round(conf * 100),
      guideline: d.guideline, section: d.section,
      reasoning: `Matched ${matched.length} of ${d.symptoms.length} characteristic symptoms (${matched.join(', ')}). Assessed against ${d.guideline}.`,
      recommended_action: d.treatment,
      matched_features: matched, red_flags: redFlagsPresent, urgency: d.urgency
    });
  }
  scored.sort((a, b) => b.confidence - a.confidence);
  const top = scored.slice(0, 4).map((d, i) => ({ ...d, rank: i + 1 }));
  if (!top.length) top.push({
    rank: 1, diagnosis: 'Undifferentiated Presentation', icd: 'R69', confidence: 25,
    guideline: 'General Clinical Assessment', section: 'Insufficient pattern match',
    reasoning: 'The selected symptoms did not match any condition in the offline database at sufficient specificity. A fuller history and examination is needed.',
    recommended_action: 'Complete a full history and physical examination. Consider basic investigations appropriate to the presenting complaint. Reassess once more clinical data is available.',
    matched_features: patientSymptoms, red_flags: [], urgency: 'Routine'
  });
  const anyEmergency = top.some(d => d.urgency === 'Emergency');
  const allRedFlags = [...new Set(top.flatMap(d => d.red_flags))];
  return {
    differentials: top,
    key_factors: patientSymptoms.slice(0, 5),
    narrative: `Based on the presenting symptoms (${patientSymptoms.join(', ')}) and recorded vitals, the offline rule-based engine matched this case against a 29-condition global reference database using symptom-overlap scoring weighted for specificity and prevalence.\n\n${anyEmergency ? 'One or more matched conditions are classified as a medical emergency. Escalate immediately regardless of confidence score.' : 'No emergency-level pattern matched. Clinical judgement should still guide next steps.'}\n\nFor full AI-generated clinical reasoning referencing both international guidelines and MOH Kenya protocols, ensure connectivity to the AI service.`,
    safety_net: allRedFlags.length ? `Watch for: ${allRedFlags.join(', ')}. Re-assess urgently if any develop or symptoms fail to improve within 48–72 hours.` : 'Re-assess if symptoms worsen, new symptoms develop, or no improvement within 48–72 hours.',
    disclaimer: 'Offline rule-based fallback — symptom-overlap scoring only. Connect to AI service for full MOH Kenya + international guideline reasoning. Decision support only; the qualified provider retains final clinical responsibility.'
  };
}

// ── RENDER RECOMMENDATIONS ──
function renderRec(data, enc) {
  S.currentRec = data;
  const rc = document.getElementById('recContainer');
  rc.innerHTML = '';
  if (!data.differentials || !data.differentials.length) {
    rc.innerHTML = '<div class="no-recommendations">No differentials generated. Add more clinical detail and retry.</div>';
    return;
  }
  const RANK = ['rank-1','rank-2','rank-3','rank-other'];
  data.differentials.forEach((d, i) => {
    const urgTag = d.urgency === 'Emergency'
      ? '<span class="urgency-tag urgency-emergency">EMERGENCY</span>'
      : d.urgency === 'Urgent' ? '<span class="urgency-tag urgency-urgent">URGENT</span>' : '';
    const flags = (d.red_flags || []).length ? `<div class="rc-flags">&#9888; Red flags: ${d.red_flags.join(', ')}</div>` : '';
    const chips = (d.matched_features || []).map(f => `<span class="matched-chip">${f}</span>`).join('');
    const card = document.createElement('div');
    card.className = `rec-card ${RANK[i] || 'rank-other'}`;
    card.innerHTML = `
      <div class="rc-head">
        <div class="rc-title">${i + 1}. ${d.diagnosis} ${urgTag}</div>
        <span class="conf-badge">${d.confidence}%</span>
      </div>
      <div class="rc-icd">ICD-10: ${d.icd} &middot; ${d.guideline}${d.section ? ', ' + d.section : ''}</div>
      <div class="rc-body"><strong>Reasoning:</strong> ${d.reasoning}</div>
      ${flags}
      <div class="matched-row">${chips}</div>
      <div class="rc-expand" id="expand-${i}">
        <div class="rc-body" style="margin-top:.5rem"><strong>Recommended action:</strong><br>${d.recommended_action}</div>
      </div>
      <button class="rc-toggle" data-i="${i}">Show treatment plan &#9662;</button>`;
    card.querySelector('.rc-toggle').addEventListener('click', e => toggleExpand(i, e.target));
    rc.appendChild(card);
  });

  const xai = document.getElementById('xaiBox');
  xai.style.display = 'block';
  document.getElementById('xaiFactors').innerHTML = (data.key_factors || []).map(f => `<span class="xai-factor">${f}</span>`).join('');
  document.getElementById('xaiDisclaimer').innerHTML = `<strong>Safety net:</strong> ${data.safety_net || 'Re-assess if symptoms worsen.'}<br><em>${data.disclaimer || ''}</em>`;

  const np = document.getElementById('narrativePanel');
  np.style.display = 'block';
  document.getElementById('narrativeMeta').textContent = new Date().toLocaleTimeString('en-GB');
  typeNarrative(data.narrative || '');
}

function toggleExpand(i, btn) {
  const el = document.getElementById('expand-' + i);
  el.classList.toggle('open');
  btn.textContent = el.classList.contains('open') ? 'Hide treatment plan \u25B4' : 'Show treatment plan \u25BE';
}

function typeNarrative(text) {
  const box = document.getElementById('narrativeBox');
  box.innerHTML = '<span class="cursor"></span>';
  let i = 0;
  const iv = setInterval(() => {
    if (i < text.length) { box.innerHTML = text.substring(0, ++i) + '<span class="cursor"></span>'; }
    else { box.textContent = text; clearInterval(iv); }
  }, 12);
}

// ── GUIDELINES ──
function renderGuides() {
  const grid = document.getElementById('guideGrid');
  grid.innerHTML = GUIDELINES.map(g => `
    <div class="guide-card" data-id="${g.id}">
      <div class="gc-icon">${g.icon}</div>
      <h3>${g.title}</h3>
      <p>${g.short}</p>
      <span class="gc-tag">${g.tag}</span>
    </div>`).join('');
  grid.querySelectorAll('.guide-card').forEach(c =>
    c.addEventListener('click', () => openGuide(c.dataset.id)));
}

function openGuide(id) {
  const g = GUIDELINES.find(x => x.id === id); if (!g) return;
  const det = document.getElementById('guideDetail');
  det.innerHTML = `<button class="btn btn-ghost btn-sm" id="guideBackBtn">&#8592; Back</button>
    <h3 style="margin:.85rem 0 .5rem;font-size:1.05rem;color:var(--navy)">${g.title}</h3>
    <div class="guide-detail-body">${g.content}</div>`;
  det.classList.add('open');
  document.getElementById('guideGrid').style.display = 'none';
  document.getElementById('guideBackBtn').addEventListener('click', () => {
    det.classList.remove('open');
    document.getElementById('guideGrid').style.display = 'grid';
  });
}

// ── HELP CONDITION GRID ──
function renderConditionGrid() {
  const grid = document.getElementById('conditionGrid');
  const bySystem = {};
  for (const [name, d] of Object.entries(DISEASE_DATABASE)) {
    if (!bySystem[d.system]) bySystem[d.system] = [];
    bySystem[d.system].push(name);
  }
  grid.innerHTML = Object.entries(bySystem).map(([sys, names]) =>
    `<div class="condition-group"><h4>${sys}</h4><ul>${names.map(n => `<li>${n}</li>`).join('')}</ul></div>`
  ).join('');
}

// ── DASHBOARD ──
function updateDashboard() {
  const today = new Date().toDateString();
  const todayEnc = S.encounters.filter(e => new Date(e.timestamp).toDateString() === today);

  document.getElementById('kpiEncounters').textContent = todayEnc.length;
  document.getElementById('kpiAI').textContent = todayEnc.length;
  document.getElementById('kpiQueue').textContent = S.queue.filter(q => q.status !== 'done').length;
  document.getElementById('kpiUrgent').textContent = todayEnc.filter(e =>
    e.recData && e.recData.differentials && e.recData.differentials.some(d => d.urgency === 'Emergency' || d.urgency === 'Urgent')
  ).length;
  document.getElementById('kpiAccepted').textContent = todayEnc.filter(e => e.accepted).length;

  const el = document.getElementById('dashUpdated');
  if (el) el.textContent = 'Last updated: ' + new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  renderDashRecent(todayEnc);
  renderCharts(todayEnc);
}

function renderDashRecent(encs) {
  const el = document.getElementById('dashRecentList');
  if (!encs.length) { el.innerHTML = '<div class="empty-state">No encounters yet today.</div>'; return; }
  el.innerHTML = encs.slice(0, 6).map(e => {
    const top = e.recData && e.recData.differentials && e.recData.differentials[0];
    return `<div class="dash-recent-row">
      <div>
        <div class="dash-recent-dx">${top ? top.diagnosis : 'Pending'}</div>
        <div class="dash-recent-meta">${e.sex}, ${e.ageBand} · ${e.symptoms.slice(0,3).join(', ')}</div>
      </div>
      <span class="status-badge ${top && top.urgency === 'Emergency' ? 'status-urgent' : top && top.urgency === 'Urgent' ? 'status-pending' : 'status-done'}">${top ? top.urgency : '—'}</span>
    </div>`;
  }).join('');
}

let chartsInit = false;
function renderCharts(encs) {
  if (typeof Chart === 'undefined') return;

  // Symptom frequency chart
  const symFreq = {};
  encs.forEach(e => e.symptoms.forEach(s => { symFreq[s] = (symFreq[s] || 0) + 1; }));
  const topSyms = Object.entries(symFreq).sort((a,b) => b[1]-a[1]).slice(0, 8);

  if (S.charts.symptom) S.charts.symptom.destroy();
  const sCtx = document.getElementById('symptomChart');
  if (sCtx && topSyms.length) {
    S.charts.symptom = new Chart(sCtx, {
      type: 'bar',
      data: { labels: topSyms.map(x=>x[0]), datasets: [{ data: topSyms.map(x=>x[1]), backgroundColor: '#00897B', borderRadius: 5 }] },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } }, responsive: true }
    });
  } else if (sCtx) {
    const ctx = sCtx.getContext('2d'); ctx.clearRect(0,0,sCtx.width,sCtx.height);
    ctx.fillStyle = '#94A3B8'; ctx.font = '13px Inter,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('No encounter data yet', sCtx.width/2, 90);
  }

  // Dx donut
  const dxFreq = {};
  encs.forEach(e => { if (e.recData && e.recData.differentials && e.recData.differentials[0]) { const d = e.recData.differentials[0].diagnosis; dxFreq[d] = (dxFreq[d]||0)+1; } });
  const topDx = Object.entries(dxFreq).sort((a,b)=>b[1]-a[1]).slice(0,5);

  if (S.charts.dx) S.charts.dx.destroy();
  const dCtx = document.getElementById('dxChart');
  if (dCtx && topDx.length) {
    S.charts.dx = new Chart(dCtx, {
      type: 'doughnut',
      data: { labels: topDx.map(x=>x[0]), datasets: [{ data: topDx.map(x=>x[1]), backgroundColor: ['#00897B','#0A2540','#F59E0B','#7C3AED','#E53E3E'] }] },
      options: { plugins: { legend: { position: 'bottom', labels: { font: { size: 10 }, boxWidth: 12 } } }, responsive: true }
    });
  } else if (dCtx) {
    const ctx = dCtx.getContext('2d'); ctx.clearRect(0,0,dCtx.width,dCtx.height);
    ctx.fillStyle = '#94A3B8'; ctx.font = '13px Inter,sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('No diagnoses yet', dCtx.width/2, 90);
  }

  // Urgency bar
  const urgent = encs.filter(e=>e.recData&&e.recData.differentials&&e.recData.differentials[0]&&e.recData.differentials[0].urgency==='Urgent').length;
  const emergency = encs.filter(e=>e.recData&&e.recData.differentials&&e.recData.differentials[0]&&e.recData.differentials[0].urgency==='Emergency').length;
  const routine = encs.length - urgent - emergency;

  if (S.charts.urgency) S.charts.urgency.destroy();
  const uCtx = document.getElementById('urgencyChart');
  if (uCtx) {
    S.charts.urgency = new Chart(uCtx, {
      type: 'bar',
      data: {
        labels: ['Routine','Urgent','Emergency'],
        datasets: [{ data: [routine, urgent, emergency], backgroundColor: ['#16A34A','#F59E0B','#E53E3E'], borderRadius: 5 }]
      },
      options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } }, responsive: true }
    });
  }
}

// ── QUEUE ──
function renderQueue() {
  const tbody = document.getElementById('queueBody');
  if (!S.queue.length) { tbody.innerHTML = '<tr><td colspan="7" class="table-empty">Queue is empty.</td></tr>'; updateQueueBadge(); return; }
  tbody.innerHTML = S.queue.map((p, i) => `
    <tr>
      <td>${i+1}</td><td><strong>${p.qno}</strong></td><td>${p.ageBand} / ${p.sex}</td>
      <td>${p.complaint}</td>
      <td>${Math.round((Date.now()-p.added)/60000)}</td>
      <td><span class="status-badge status-${p.status}">${p.status==='urgent'?'Urgent':p.status==='done'?'Done':'Waiting'}</span></td>
      <td style="display:flex;gap:.35rem">
        <button class="btn btn-primary btn-sm" data-action="resume" data-i="${i}">See Patient</button>
        <button class="btn btn-ghost btn-sm" data-action="done" data-i="${i}">Done</button>
      </td>
    </tr>`).join('');
  tbody.querySelectorAll('[data-action="resume"]').forEach(b => b.addEventListener('click', () => loadFromQueue(parseInt(b.dataset.i))));
  tbody.querySelectorAll('[data-action="done"]').forEach(b => b.addEventListener('click', () => markDone(parseInt(b.dataset.i))));
  updateQueueBadge();
}

function saveQueue() {
  const complaint = document.getElementById('qComplaint').value.trim();
  if (!complaint) { toast('Enter a chief complaint.', 'error'); return; }
  S.queue.push({ qno: 'Q-' + String(S.queue.length+1).padStart(3,'0'), ageBand: document.getElementById('qAgeBand').value, sex: document.getElementById('qSex').value, complaint, status: document.getElementById('qPriority').value, added: Date.now() });
  closeModal('queueModal'); document.getElementById('qComplaint').value = '';
  renderQueue(); toast('Patient added to queue.', 'success');
}

function loadFromQueue(i) {
  const p = S.queue[i];
  document.getElementById('ageBand').value = p.ageBand;
  document.getElementById('sex').value = p.sex;
  nav('encounter'); toast('Patient data loaded.', 'info');
}

function markDone(i) { S.queue[i].status = 'done'; renderQueue(); }

function updateQueueBadge() {
  const n = S.queue.filter(p => p.status === 'pending' || p.status === 'urgent').length;
  const b = document.getElementById('queueBadge'); b.textContent = n; b.style.display = n ? '' : 'none';
}

// ── RECENT ──
function renderRecent() {
  const list = document.getElementById('encList');
  if (!S.encounters.length) { list.innerHTML = '<div class="enc-card" style="justify-content:center;color:var(--slate)">No encounters recorded yet.</div>'; return; }
  list.innerHTML = S.encounters.slice(0,10).map(e => {
    const top = e.recData && e.recData.differentials && e.recData.differentials[0];
    return `<div class="enc-card">
      <div class="enc-left">
        <div class="enc-dx">${e.id} &middot; ${e.sex}, ${e.ageBand}</div>
        <div class="enc-meta">${e.symptoms.slice(0,4).join(', ')}${e.symptoms.length>4?'…':''} &middot; T:${e.temperature}°C &middot; BP:${e.bloodPressure}</div>
      </div>
      <div class="enc-right">
        <div class="enc-time">${new Date(e.timestamp).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})}</div>
        ${top ? `<span class="status-badge status-${top.urgency==='Emergency'?'urgent':top.urgency==='Urgent'?'pending':'done'}">${top.diagnosis.substring(0,28)}</span>` : '<span class="status-badge status-pending">Pending</span>'}
        ${top ? `<div class="enc-conf-note">${top.confidence}% confidence</div>` : ''}
      </div>
    </div>`;
  }).join('');
}

// ── ACCEPT / OVERRIDE / FEEDBACK ──
function acceptTop() {
  if (!S.currentEnc || !S.currentRec) { toast('No recommendation available.', 'error'); return; }
  const top = S.currentRec.differentials[0];
  S.currentEnc.accepted = { diagnosis: top.diagnosis, icd: top.icd, method: 'Accepted' };
  toast('Accepted: ' + top.diagnosis, 'success');
  renderRecent(); nav('encounter'); clearForm();
}

function saveOverride() {
  const dx = document.getElementById('overrideDx').value.trim();
  if (!dx) { toast('Enter a diagnosis.', 'error'); return; }
  if (S.currentEnc) S.currentEnc.accepted = { diagnosis: dx, icd: document.getElementById('overrideIcd').value, method: 'Override', reason: document.getElementById('overrideReason').value };
  closeModal('overrideModal'); toast('Override recorded: ' + dx, 'success'); renderRecent();
}

let fbRating = '';
function setFbRating(val, btn) {
  fbRating = val;
  document.querySelectorAll('[data-fb]').forEach(b => b.classList.toggle('selected', b === btn));
}

function saveFeedback() {
  if (S.currentEnc) S.currentEnc.feedback = { rating: fbRating, comment: document.getElementById('feedbackText').value };
  closeModal('feedbackModal'); toast('Feedback submitted.', 'success');
  fbRating = ''; document.querySelectorAll('[data-fb]').forEach(b => b.classList.remove('selected'));
  document.getElementById('feedbackText').value = '';
}

function printRec() { window.print(); }

// ── USER MANAGEMENT ──
function loadUsers() {
  try { return JSON.parse(localStorage.getItem('knhdss_users') || '[]'); } catch { return []; }
}
function saveUsersStore(users) { localStorage.setItem('knhdss_users', JSON.stringify(users)); }

function renderUsersTable() {
  const users = loadUsers();
  const tbody = document.getElementById('usersBody');
  const adminRow = `<tr>
    <td><strong>System Administrator</strong></td>
    <td>admin</td>
    <td>—</td>
    <td><span class="role-badge role-admin">Admin</span></td>
    <td>Administration</td>
    <td>Administrator</td>
    <td><em style="color:var(--slate);font-size:.76rem">Built-in account</em></td>
  </tr>`;
  if (!users.length) { tbody.innerHTML = adminRow; return; }
  tbody.innerHTML = adminRow + users.map((u, i) => `<tr>
    <td><strong>${u.name}</strong></td>
    <td>${u.username}</td>
    <td>${u.email || '—'}</td>
    <td><span class="role-badge role-${u.role}">${u.role === 'admin' ? 'Admin' : 'User'}</span></td>
    <td>${u.department || '—'}</td>
    <td>${u.cadre || '—'}</td>
    <td style="display:flex;gap:.35rem">
      <button class="btn btn-ghost btn-sm" data-action="resetpw" data-i="${i}">Reset PW</button>
      <button class="btn btn-danger btn-sm" data-action="delete" data-i="${i}">Delete</button>
    </td>
  </tr>`).join('');
  tbody.querySelectorAll('[data-action="resetpw"]').forEach(b => b.addEventListener('click', () => openResetPw(parseInt(b.dataset.i))));
  tbody.querySelectorAll('[data-action="delete"]').forEach(b => b.addEventListener('click', () => deleteUser(parseInt(b.dataset.i))));
}

function initUserManagement() {
  const saveBtn = document.getElementById('saveUserBtn');
  if (saveBtn) saveBtn.addEventListener('click', addUser);
  const resetBtn = document.getElementById('saveResetPwBtn');
  if (resetBtn) resetBtn.addEventListener('click', doResetPw);
  renderUsersTable();
}

async function addUser() {
  const name = document.getElementById('newUserName').value.trim();
  const username = document.getElementById('newUserUsername').value.trim().toLowerCase();
  const email = document.getElementById('newUserEmail').value.trim().toLowerCase();
  const password = document.getElementById('newUserPassword').value;
  const cadre = document.getElementById('newUserCadre').value;
  const dept = document.getElementById('newUserDept').value.trim();
  const role = document.getElementById('newUserRole').value;
  const errEl = document.getElementById('addUserError');

  if (!name || !username || !password) { errEl.textContent = 'Name, username and password are required.'; errEl.classList.remove('hidden'); return; }
  if (password.length < 6) { errEl.textContent = 'Password must be at least 6 characters.'; errEl.classList.remove('hidden'); return; }

  const users = loadUsers();
  if (username === 'admin' || users.find(u => u.username === username)) { errEl.textContent = 'Username already exists. Choose a different one.'; errEl.classList.remove('hidden'); return; }

  errEl.classList.add('hidden');
  const passwordHash = await sha256(password);
  users.push({ name, username, email, cadre, department: dept || 'Outpatient Department', role, passwordHash });
  saveUsersStore(users);
  closeModal('addUserModal');
  renderUsersTable();
  ['newUserName','newUserUsername','newUserEmail','newUserPassword','newUserDept'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  toast('User created: ' + name, 'success');
}

function openResetPw(i) {
  const users = loadUsers();
  document.getElementById('resetPwLabel').textContent = 'Reset password for: ' + users[i].name;
  document.getElementById('resetPwValue').value = '';
  document.getElementById('resetPwUsername').value = users[i].username;
  document.getElementById('resetPwError').classList.add('hidden');
  showModal('resetPwModal');
}

async function doResetPw() {
  const pw = document.getElementById('resetPwValue').value;
  const username = document.getElementById('resetPwUsername').value;
  const errEl = document.getElementById('resetPwError');
  if (pw.length < 6) { errEl.textContent = 'Minimum 6 characters.'; errEl.classList.remove('hidden'); return; }
  const users = loadUsers();
  const idx = users.findIndex(u => u.username === username);
  if (idx === -1) { errEl.textContent = 'User not found.'; errEl.classList.remove('hidden'); return; }
  users[idx].passwordHash = await sha256(pw);
  saveUsersStore(users);
  closeModal('resetPwModal');
  toast('Password reset for ' + users[idx].name, 'success');
}

function deleteUser(i) {
  const users = loadUsers();
  if (!users[i]) return;
  const name = users[i].name;
  showConfirm({
    title: 'Delete User',
    body: `Permanently delete user account for "${name}"? This cannot be undone.`,
    confirmLabel: 'Delete',
    onConfirm: () => {
      users.splice(i, 1);
      saveUsersStore(users);
      renderUsersTable();
      toast('User deleted: ' + name, 'success');
    }
  });
}

// ── EVALUATION ──
function submitEval() {
  const u = document.getElementById('usability').value;
  const t = document.getElementById('trust').value;
  toast(`Evaluation submitted — Usability: ${u}/10 · Trust: ${t}/10 · Stars: ${S.starRating}/5`, 'success');
  document.getElementById('evalComments').value = '';
}

// ── PROFILE ──
function saveProfile() {
  S.providerName = document.getElementById('providerName').value || 'Healthcare Provider';
  S.providerDept = document.getElementById('providerDept').value || 'Outpatient Department';
  applyProviderToUI();
  const session = getSession();
  if (session) {
    session.name = S.providerName; session.department = S.providerDept;
    const inLocal = !!localStorage.getItem('knhdss_session');
    (inLocal ? localStorage : sessionStorage).setItem('knhdss_session', JSON.stringify(session));
  }
  closeModal('profileModal'); toast('Profile updated.', 'success');
}

// ── STARS ──
function initStars() {
  document.querySelectorAll('.star').forEach(star => {
    star.addEventListener('click', () => {
      S.starRating = parseInt(star.dataset.v);
      document.querySelectorAll('.star').forEach(s => s.classList.toggle('lit', parseInt(s.dataset.v) <= S.starRating));
    });
  });
}

// ── MODALS ──
function showModal(id) { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

let confirmCallback = null;
function showConfirm(opts = {}) {
  document.getElementById('confirmTitle').textContent = opts.title || 'Confirm';
  document.getElementById('confirmBody').textContent = opts.body || '';
  const wrap = document.getElementById('confirmInputWrap');
  const input = document.getElementById('confirmInput');
  const hasInput = opts.placeholder !== undefined;
  wrap.style.display = hasInput ? '' : 'none';
  if (hasInput) { input.value = ''; input.placeholder = opts.placeholder || ''; }
  document.getElementById('confirmActionBtn').textContent = opts.confirmLabel || 'Confirm';
  confirmCallback = opts.onConfirm || null;
  showModal('confirmModal');
  if (hasInput) setTimeout(() => input.focus(), 50);
}

function runConfirmAction() {
  const val = document.getElementById('confirmInput').value;
  if (typeof confirmCallback === 'function') {
    if (confirmCallback(val) === false) return;
  }
  closeModal('confirmModal');
}

function initModalClosers() {
  document.querySelectorAll('[data-close]').forEach(btn =>
    btn.addEventListener('click', () => closeModal(btn.dataset.close)));
  document.addEventListener('click', e => {
    if (e.target.classList.contains('modal-overlay')) e.target.classList.remove('open');
  });
  document.getElementById('confirmActionBtn').addEventListener('click', runConfirmAction);
}

// ── USER MENU ──
function initMenus() {
  const toggle = document.getElementById('navUserToggle');
  const menu = document.getElementById('userMenu');
  toggle.addEventListener('click', e => { e.stopPropagation(); menu.classList.toggle('open'); });
  document.addEventListener('click', () => menu.classList.remove('open'));
  document.getElementById('profileMenuBtn').addEventListener('click', () => {
    menu.classList.remove('open');
    document.getElementById('providerName').value = S.providerName;
    document.getElementById('providerDept').value = S.providerDept;
    showModal('profileModal');
  });
  document.getElementById('logoutBtn').addEventListener('click', () => { clearSession(); window.location.href = 'login.html'; });
}

// ── ACTION BUTTONS ──
function initActionButtons() {
  document.getElementById('overrideOpenBtn').addEventListener('click', () => showModal('overrideModal'));
  document.getElementById('feedbackOpenBtn').addEventListener('click', () => showModal('feedbackModal'));
  document.getElementById('addToQueueBtn').addEventListener('click', () => showModal('queueModal'));
  document.getElementById('saveOverrideBtn').addEventListener('click', saveOverride);
  document.getElementById('saveFeedbackBtn').addEventListener('click', saveFeedback);
  document.getElementById('saveQueueBtn').addEventListener('click', saveQueue);
  document.getElementById('saveProfileBtn').addEventListener('click', saveProfile);
  document.querySelectorAll('[data-fb]').forEach(btn =>
    btn.addEventListener('click', () => setFbRating(btn.dataset.fb, btn)));
  const atqTop = document.getElementById('addToQueueTopBtn');
  if (atqTop) atqTop.addEventListener('click', () => showModal('queueModal'));
}

// ── FIELD ERRORS ──
function showFieldError(id) { const el = document.getElementById(id); if (el) el.classList.remove('hidden'); }
function hideFieldError(id) { const el = document.getElementById(id); if (el) el.classList.add('hidden'); }

// ── TOAST ──
function toast(msg, type = 'info') {
  const c = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = `toast ${type}`; t.textContent = msg; c.appendChild(t);
  setTimeout(() => t.remove(), 4000);
}
