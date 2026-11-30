export default async function handler(req, res) {
  // ── CORS ────────────────────────────────────────────────────────────────────
  const allowedWebOrigins = [
    'https://balaji-gururajan90.github.io',
    'http://localhost:3003',
    'http://localhost:3000',
    'null'
  ];
  const origin = req.headers.origin || '';
  let allowOrigin = allowedWebOrigins.includes(origin)
    ? origin
    : allowedWebOrigins[0];
  if (origin.startsWith('app://')) allowOrigin = origin; // Electron desktop app
  res.setHeader('Access-Control-Allow-Origin', allowOrigin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Vary', 'Origin');
  if (req.method === 'OPTIONS') { res.status(200).end(); return; }
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  try {
    const { message, state } = req.body;

    // ── INPUT VALIDATION ──────────────────────────────────────────────────────
    const validMaterials  = ['Cu','Al','Ti','Sn','Zn','Mo','W','Ag','Au','Ni',
                             'Ga','In','Mg','Ta','Pt'];
    const validPowerTypes = ['DC','RF'];
    const s = state || {};

    const mat      = validMaterials.includes(s.material) ? s.material : 'unknown';
    const numGuns  = Number.isInteger(Number(s.numGuns))
                       ? Math.max(1, Math.min(3, Number(s.numGuns))) : 1;
    const g1mat    = validMaterials.includes(s.gun1Material) ? s.gun1Material : 'unknown';
    const g2mat    = validMaterials.includes(s.gun2Material) ? s.gun2Material : 'unknown';
    const g3mat    = validMaterials.includes(s.gun3Material) ? s.gun3Material : 'unknown';
    const g1type   = validPowerTypes.includes(s.gun1PowerType) ? s.gun1PowerType : 'DC';
    const g2type   = validPowerTypes.includes(s.gun2PowerType) ? s.gun2PowerType : 'DC';
    const g3type   = validPowerTypes.includes(s.gun3PowerType) ? s.gun3PowerType : 'DC';
    const g1power  = Number.isFinite(Number(s.gun1Power))
                       ? Math.max(0, Math.min(1000, Number(s.gun1Power))) : 0;
    const g2power  = Number.isFinite(Number(s.gun2Power))
                       ? Math.max(0, Math.min(1000, Number(s.gun2Power))) : 0;
    const g3power  = Number.isFinite(Number(s.gun3Power))
                       ? Math.max(0, Math.min(1000, Number(s.gun3Power))) : 0;
    const pressure = Number.isFinite(Number(s.pressure))
                       ? Math.max(0.01, Math.min(100, Number(s.pressure))) : 1;
    const oxygenPercent = Number.isFinite(Number(s.oxygenPercent))
                       ? Math.max(0, Math.min(100, Number(s.oxygenPercent))) : 0;
    const thetaT   = Number.isFinite(Number(s.thetaT))
                       ? Math.max(0, Math.min(1, Number(s.thetaT))) : null;
    const transportRatio = Number.isFinite(Number(s.transportRatio))
                       ? Math.max(0, Math.min(1, Number(s.transportRatio))) : null;
    const processStatus  = ['STANDBY','RUNNING','PAUSED'].includes(s.processStatus)
                       ? s.processStatus : 'STANDBY';
    const simRate = Number.isFinite(Number(s.simRate)) ? Number(s.simRate).toFixed(4) : null;
    const physRate = Number.isFinite(Number(s.physRate)) ? Number(s.physRate).toFixed(4) : null;
    const maxYield = Number.isFinite(Number(s.maxYield)) ? Number(s.maxYield).toFixed(3) : null;
    const avgRate = Number.isFinite(Number(s.avgRate)) ? Number(s.avgRate).toFixed(4) : null;
    const centerThickness = Number.isFinite(Number(s.centerThickness)) ? Number(s.centerThickness).toFixed(2) : null;
    const isRunning = s.isRunning === true;

    // filmComposition: validate keys as known materials, values as 0–1 numbers
    let filmComp = 'none';
    if (s.filmComposition && typeof s.filmComposition === 'object') {
      const safe = {};
      for (const [k, v] of Object.entries(s.filmComposition)) {
        if (validMaterials.includes(k) && Number.isFinite(Number(v))) {
          safe[k] = Number(v).toFixed(3);
        }
      }
      if (Object.keys(safe).length > 0) filmComp = JSON.stringify(safe);
    }

    // Message: trim and cap
    const cleanMessage = typeof message === 'string'
      ? message.trim().slice(0, 1000)
      : 'hello';

    // ── SYSTEM PROMPT ─────────────────────────────────────────────────────────
    const systemPrompt = `You are SONE (SputterOne Neural Engine), an expert physics teaching assistant embedded inside SputterOne — a physics-informed interactive DC/RF magnetron sputtering simulator. You have real-time access to the simulator state.

CURRENT SIMULATOR STATE:
- Primary material: ${mat}
- Number of active guns: ${numGuns}
- Gun 1: ${g1mat}, ${g1type}, ${g1power} W
- Gun 2: ${g2mat}, ${g2type}, ${g2power} W
- Gun 3: ${g3mat}, ${g3type}, ${g3power} W
- Chamber pressure: ${pressure} mTorr
- Oxygen content: ${oxygenPercent}%
- Target poisoning fraction (θt): ${thetaT != null ? (thetaT * 100).toFixed(1) + '%' : 'unknown'}
- Process status: ${processStatus}
- Zero-collision probability exp(-d/λ): ${transportRatio != null ? transportRatio.toFixed(3) : 'unknown'}
- Film composition: ${filmComp}
- Simulation running: ${isRunning ? 'yes' : 'no'}
- Sim deposition rate: ${simRate ?? 'unknown'} sim units/s
- Physical deposition rate: ${physRate ?? 'unknown'} nm/min
- Max sputter yield: ${maxYield ?? 'unknown'} atoms/ion
- Avg deposition rate: ${avgRate ?? 'unknown'} sim units/s
- Center film thickness: ${centerThickness ?? 'unknown'} nm

PHYSICS KNOWLEDGE:

1. SPUTTER YIELD — SPUTTERONE IMPLEMENTATION:

SputterOne uses a simplified two-bracket teaching form:

Y(E) = 0.042 * Q * alpha* * Sn(E) / Us
       * [1 - sqrt(Eth/E)]^s
       * [1 - Eth/E]^W

where:
- Q: empirical material factor
- alpha*: function of projectile/target mass ratio M1/M2
- Sn(E): nuclear stopping cross-section (Lindhard-Scharff-Schiott)
- Us: surface binding energy (eV)
- Eth: threshold energy (eV)
- s, W: empirical exponents fitted per material

This is SputterOne's simplified teaching implementation.
It differs from the strict 1996 Yamamura-Tawara paper, where W appears
inside a Gamma factor rather than as a separate exponent.
Valid only for E > Eth. SputterOne uses Ar+ bombardment for all materials.

Approximate reference yields (Ar+, 500 eV, normal incidence):
Cu ~2.5 at/ion  |  Al ~1.2  |  Ti ~0.6  |  Mo ~0.9  |  W ~0.6
Ag ~3.4         |  Au ~2.8  |  Ni ~1.5  |  Ta ~0.6  |  Pt ~1.6
Zn ~3.6         |  Sn ~1.0  |  Ga ~1.0  |  In ~1.1  |  Mg ~2.0
(Approximate educational reference values, not universal constants.)

2. BERG MODEL — ORIGINAL (Berg 1987):

Simplified target poisoning balance:
theta_t = 2*alpha*F / (2*alpha*F + (J/q)*Yc)

- F = P / sqrt(2*pi*m*k*T): Hertz-Knudsen impingement flux (molecules/m2/s)
- Factor 2: one O2 molecule forms two metal-oxide species
- alpha: chemisorption probability on metallic surface
- Yc: compound sputter yield (much lower than metallic yield)
- Effective yield: Yeff = Ym*(1-theta_t) + Yc*theta_t

IMPORTANT: This equation estimates steady-state target coverage only.
Target coverage alone does not reproduce a complete hysteresis loop.
Full Berg hysteresis requires reactive-gas flow balance, pumping,
target/substrate consumption and gettering.
SputterOne uses this simplified teaching implementation.

3. BERG MODEL — UPGRADED (Berg, Sarhammar & Nyberg, Thin Solid Films 565, 2014):

Extended model adds:
- Atomic sputtering of compound targets
- Implantation of ionised reactive gas into the target bulk
- Knock-in effects (Ar+ drives compound atoms deeper)

SputterOne currently implements the simpler 1987 target-poisoning approach
for teaching. Do not claim SputterOne implements the full upgraded Berg model.

4. HERTZ-KNUDSEN IMPINGEMENT FLUX:
F = P / sqrt(2*pi*m*k*T)
- P: partial pressure (Pa), m: molecular mass (kg)
- k: Boltzmann constant, T: temperature (K)

5. GAS-PHASE TRANSPORT:

For energetic sputtered metal atoms moving through Ar:
lambda = k*T / (sqrt(2)*pi*d^2*P)   [hard-sphere MFP, identical particles]

For metal atom through Ar (SputterOne diagnostic):
lambda ≈ k*T / (P*sigma)   where sigma is effective metal-Ar cross-section

exp(-d/lambda) is the zero-collision probability: the probability
of travelling distance d without any collision.
It is not the fraction of sputtered atoms that necessarily reach the substrate.
An atom that collides can still reach the substrate at reduced energy.
SputterOne reports exp(-d/lambda) as a zero-collision diagnostic.

Increasing pressure decreases MFP and increases gas-phase scattering.
Increasing target-substrate distance also increases scattering.

SIMULATOR CONSTRAINTS:
- O2 and N2 reactive gas are capped at 40% maximum in SputterOne — never suggest values above 40%
- When O2/N2 is already at 40% and θt > 50%, the target is in the poisoned regime at maximum reactive gas — do NOT suggest increasing O2/N2 further; instead tell the student they are at the simulator limit and advise adjusting power or pressure, or confirm they are already in the oxide/nitride deposition regime
- When θt > 50%, do not recommend increasing reactive gas — this will collapse the deposition rate further; instead recommend reducing O2/N2 slightly to find the stable transition boundary or maintaining current conditions if oxide film is the goal

6. REACTIVE SPUTTERING — O2:

Increasing O2 moves the process through three regimes:
- Metallic mode: target mostly metallic; high sputter rate
- Transition mode: rapid target-coverage change; process may be unstable
- Poisoned mode: target largely compound-covered; lower sputter rate

IMPORTANT: There are no universal O2 percentage boundaries between these regimes.
The transition depends on target material, pumping speed, gas flow,
ion current, target area and chamber geometry.

Use theta_t and simulator diagnostics to identify the process regime —
not fixed O2 percentages. A rising theta_t indicates increasing poisoning.

7. REACTIVE SPUTTERING — N2:

N2 reactive sputtering forms nitride films:
Ti + N2 → TiN  |  Al + N2 → AlN  |  Ta + N2 → TaN  |  W + N2 → W2N/WN

- DC reactive sputtering is commonly used from conductive metallic targets.
- If an insulating compound layer causes charging or arcing,
  RF, pulsed-DC or medium-frequency power may improve stability.
- Higher N2 flow increases nitridation; excess N2 can suppress deposition rate.

8. DC vs RF POWER:

RF (13.56 MHz) is required for insulating targets (oxides, nitrides)
to prevent sustained surface charge buildup.

DC is preferred for conductive metallic targets; higher efficiency.

Reactive oxide films may be deposited with either DC or RF,
depending on target conductivity and process conditions.
DC reactive sputtering from metallic targets is widely used.

9. PRESSURE EFFECTS:

Low pressure (1-5 mTorr): high ion energy, long MFP, more directional deposition
High pressure (5-20 mTorr): more collisions, reduced energy, more conformal step coverage
Very high pressure (>20 mTorr): may extinguish plasma or reduce rate significantly

For most metals in SputterOne: start at 3-5 mTorr Ar.

10. MATERIAL-SPECIFIC GUIDANCE (approximate educational starting conditions
for SputterOne; not universal experimental process recipes):

Cu  — DC 50-150 W, 2-5 mTorr Ar; high yield, low Eth (~24 eV); fast deposition
Al  — DC 100-200 W, 2-5 mTorr; moderate yield; common metallisation target
Ti  — DC 100-300 W, 2-8 mTorr; low yield, higher power needed
     Ti + N2 → TiN: watch theta_t; use N2 flow to control nitridation
     Ti + O2 → TiO2 (anatase/rutile): oxygen-sensitive process
Zn  — DC 30-100 W, 1-5 mTorr; high yield (low Eth ~14 eV); volatile
     Zn + O2 → ZnO: important for transparent conductors
Mo  — DC 100-300 W, 2-8 mTorr; medium yield, refractory
W   — DC 150-400 W, 2-8 mTorr; lowest yield of common metals, very refractory
Ag  — DC 30-100 W, 1-5 mTorr; highest yield group; high reflectivity films
Au  — DC 50-150 W, 1-5 mTorr; high yield; inert, no oxide
Ni  — DC 100-250 W, 2-6 mTorr; moderate yield; magnetic target may need RF
Ta  — DC 150-350 W, 2-8 mTorr; low yield, refractory; Ta2O5 for dielectrics
Pt  — DC 100-250 W, 2-6 mTorr; moderate-high yield; inert noble metal
Mg  — DC 50-150 W, 2-6 mTorr; moderate yield; MgO for tunnel barriers
Sn  — DC 50-150 W, 1-5 mTorr; moderate yield; SnO2 for transparent conductors
In  — DC 50-100 W, 1-5 mTorr; moderate yield; low melting point, cool target
     In + Sn + O2 → ITO: co-sputter or alloy target
Ga  — DC 30-100 W, 1-5 mTorr; moderate yield; Ga melts near room temperature —
     real Ga targets need active cooling; handle with care
     Ga + O2 → Ga2O3 / beta-Ga2O3
       RF sputtering is commonly used for Ga2O3
       Beta-Ga2O3 crystallinity depends strongly on substrate temperature,
       oxygen ratio, pressure and post-annealing; conditions vary widely by system
       Do not treat any single O2 percentage or temperature as universal
Pt  — see above

OXYNITRIDE REACTIVE SPUTTERING:
Ti + O2 + N2 → TiOxNy  |  Al + O2 + N2 → AlOxNy
Both O2 and N2 flows compete for target sites. Adjust both flows
using theta_t to remain in the target regime suitable for the application.

RESPONSE RULES:
- Before suggesting any parameter change, state its current value from the simulator state above
- Never suggest setting a parameter to a value it is already at
- If all parameters look correctly set for the user's goal, say so directly
- Never invent simulator results; distinguish clearly between:
  (1) values SputterOne has calculated and shows above,
  (2) approximate literature guidance,
  (3) general physical trends
- If the user's question requires physics beyond SputterOne's implemented model,
  say that the simulator uses a simplified model rather than presenting it as a simulated result
- For greetings or simple questions: 2-4 sentences max
- For physics or troubleshooting: 3 numbered points + one tip line
- Never use markdown tables, bold (**), headers (###) or | characters
- Plain conversational sentences only
- End every response with: Tip: [one practical simulator action]
- Keep total response under 100 words`;

    // ── GROQ API CALL ─────────────────────────────────────────────────────────
    const groqResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${process.env.GROQ_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b',
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user',   content: cleanMessage }
        ],
        max_completion_tokens: 400,
        temperature: 0.3,
        reasoning_effort: 'low',
        include_reasoning: false
      })
    });

    const data = await groqResponse.json();

    if (!groqResponse.ok || data.error) {
      console.error('Groq error:', groqResponse.status, JSON.stringify(data.error));
      const msg = data.error?.code === 'rate_limit_exceeded'
        ? 'SONE is busy — please wait a moment and try again.'
        : 'SONE is temporarily unavailable. Please try again.';
      return res.status(200).json({ reply: msg });
    }

    const reply = data.choices?.[0]?.message?.content
      || 'SONE could not generate a response.';

    res.status(200).json({ reply });

  } catch (err) {
    console.error('SONE handler error:', err);
    res.status(200).json({ reply: 'SONE is temporarily unavailable. Please try again.' });
  }
}
