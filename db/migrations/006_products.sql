ALTER TABLE palonex_private.admin_staff ADD COLUMN product_role text
  CHECK (product_role IN ('editor','publisher'));

CREATE TABLE palonex_private.product_category (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL
);

CREATE TABLE palonex_private.product (
  slug text PRIMARY KEY CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text NOT NULL,
  category text NOT NULL REFERENCES palonex_private.product_category(slug),
  description text NOT NULL,
  headline text NOT NULL,
  motif text NOT NULL CHECK (motif IN ('rings','blocks','grid','steps','lens','calendar','waves')),
  problem text NOT NULL,
  solution text NOT NULL,
  audience text NOT NULL,
  capabilities jsonb NOT NULL CHECK (jsonb_typeof(capabilities)='array'),
  use_cases jsonb NOT NULL CHECK (jsonb_typeof(use_cases)='array'),
  use_cases_first boolean NOT NULL DEFAULT false,
  direction text NOT NULL,
  status text NOT NULL DEFAULT 'concept' CHECK (status IN ('concept','research','development','beta','available','maintenance','discontinued')),
  published boolean NOT NULL DEFAULT false,
  featured boolean NOT NULL DEFAULT false,
  sort_order smallint NOT NULL DEFAULT 100 CHECK (sort_order >= 0),
  application_url text,
  website_url text,
  seo_title text,
  seo_description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  version integer NOT NULL DEFAULT 1,
  CHECK (NOT published OR status NOT IN ('beta','available') OR application_url IS NOT NULL),
  CHECK (NOT featured OR status <> 'discontinued')
);
CREATE INDEX product_public_order_idx ON palonex_private.product(sort_order, slug) WHERE published;

CREATE TABLE palonex_private.product_destination (
  product_slug text NOT NULL REFERENCES palonex_private.product(slug),
  url text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_slug, url)
);

CREATE VIEW palonex_private.product_public AS
SELECT p.slug, p.name, p.category, c.name AS category_name, p.description, p.headline, p.motif,
  p.problem, p.solution, p.audience, p.capabilities, p.use_cases, p.use_cases_first, p.direction,
  p.status, p.featured, p.sort_order,
  CASE WHEN p.status IN ('beta','available') AND app.active THEN p.application_url END AS application_url,
  CASE WHEN p.status <> 'discontinued' AND website.active THEN p.website_url END AS website_url,
  p.seo_title, p.seo_description, p.updated_at
FROM palonex_private.product p
JOIN palonex_private.product_category c ON c.slug=p.category
LEFT JOIN palonex_private.product_destination app ON (app.product_slug, app.url)=(p.slug,p.application_url)
LEFT JOIN palonex_private.product_destination website ON (website.product_slug, website.url)=(p.slug,p.website_url)
WHERE p.published;

CREATE TABLE palonex_private.product_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_slug text REFERENCES palonex_private.product(slug),
  actor_id text NOT NULL,
  action text NOT NULL CHECK (action IN ('created','updated','category_created','category_updated','destination_approved','destination_revoked')),
  details jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX product_audit_activity_idx ON palonex_private.product_audit(product_slug, created_at DESC, id DESC);

-- Existing, publicly described product concepts. No launch destinations are seeded.
INSERT INTO palonex_private.product_category (slug,name) VALUES
  ('food-intelligence','Food intelligence'),
  ('housing-discovery','Housing discovery'),
  ('medicine-information','Medicine information'),
  ('education-and-careers','Education and careers'),
  ('visual-accessibility','Visual accessibility'),
  ('event-planning','Event planning'),
  ('communication-accessibility','Communication accessibility');

INSERT INTO palonex_private.product
  (slug,name,category,description,headline,motif,problem,solution,audience,capabilities,use_cases,
   use_cases_first,direction,status,published,featured,sort_order) VALUES
  ('foodsnap','FoodSnap','food-intelligence','A concept for tracking food freshness, nutrition and inventory.','Make better use of what’s in your kitchen.','rings','It’s easy to lose track of ingredients once they’re put away. Labels, storage dates and meal plans rarely live in the same place.','FoodSnap would bring pantry records and food information into one view, so households can decide what to use first and plan around what they already have.','Home cooks, shared households and people planning meals on a budget.','[{"title":"Pantry inventory","text":"Log ingredients, quantities and storage dates in an editable list."},{"title":"Use-first reminders","text":"Surface items based on recorded dates and storage information."},{"title":"Nutrition references","text":"Look up nutrition data and see its source and serving size."}]','[{"title":"Before a grocery run","text":"Check what’s already in the pantry and what needs replacing."},{"title":"At meal planning time","text":"Start with ingredients that have been in storage the longest."}]',false,'Explore a manual inventory prototype before evaluating photo-assisted logging. Freshness estimates would need clear uncertainty and food-safety guidance.','concept',true,true,10),
  ('rentify','Rentify','housing-discovery','A concept for comparing rentals and exploring roommate compatibility.','Find a place that fits how you live.','blocks','Renters often compare scattered listings while trying to account for commute, total costs and shared-house expectations.','Rentify would organize rental options around preferences the renter chooses, with explainable comparisons and optional roommate criteria.','Students moving to a new city, first-time renters and people exploring shared housing.','[{"title":"Explainable shortlists","text":"Show how each option matches chosen price, location and amenity preferences."},{"title":"Total cost comparison","text":"Record deposits, fees and monthly costs alongside base rent."},{"title":"Shared-living preferences","text":"Compare household routines with information each participant chooses to share."}]','[{"title":"Compare two neighborhoods","text":"Review possible trade-offs between rent and commute."},{"title":"Prepare for a roommate conversation","text":"Use shared preferences to discuss routines before arranging a visit."}]',true,'Start by testing structured comparisons with renter-entered listings. Evaluate listing provenance, consent and fair-housing safeguards before considering recommendations.','concept',true,false,20),
  ('mediassist','MediAssist','medicine-information','A concept for finding reliable medicine and prescription information.','Read medicine information with more context.','grid','Medicine leaflets and prescriptions can contain unfamiliar terms, and similarly named products can be easy to confuse.','MediAssist would help people locate source-linked medicine information and prepare questions for a pharmacist or clinician.','People reading their own medicine information and caregivers helping them prepare for a consultation.','[{"title":"Source-linked summaries","text":"Link explanations to the relevant official reference or leaflet."},{"title":"Identity confirmation","text":"Ask the reader to confirm the name and strength before opening information."},{"title":"Question preparation","text":"Organize points to raise with a healthcare professional."}]','[{"title":"Read a new leaflet","text":"Locate an explanation of an unfamiliar label term."},{"title":"Prepare for a pharmacy visit","text":"Bring questions about instructions that need clarification."}]',false,'Evaluate reference quality, language clarity and privacy with professional input. Scope the concept to information lookup and consultation preparation.','concept',true,false,30),
  ('skilledge','SkillEdge','education-and-careers','A concept for exploring career paths, courses and learning priorities.','Turn a career interest into a learning plan.','steps','Course catalogs and job descriptions offer plenty of choices but rarely explain which skills to learn first or how to practise them.','SkillEdge would turn a learner’s goals, current skills and time budget into an editable set of learning milestones.','Students, early-career professionals and people exploring a career change.','[{"title":"Role and skill mapping","text":"Explore the skills associated with a role and record prior experience."},{"title":"Resource comparison","text":"Compare courses by prerequisites, format, cost and time commitment."},{"title":"Practice milestones","text":"Pair learning goals with projects that demonstrate progress."}]','[{"title":"Choose a first course","text":"Compare prerequisites before committing to a course."},{"title":"Connect study to a portfolio","text":"Plan a project around skills practised during a learning milestone."}]',true,'Prototype editable pathways for a small set of roles and evaluate whether learners understand the reasoning behind each suggested step.','concept',true,true,40),
  ('visioncare','VisionCare','visual-accessibility','A concept for on-demand visual descriptions and text access.','Make visual information easier to access.','lens','Everyday labels, signs and images can be difficult to read or interpret without an accessible alternative.','VisionCare would explore user-controlled capture and short audio or text descriptions of everyday visual information.','Blind and low-vision users and people who prefer spoken access to visual information.','[{"title":"Text access","text":"Explore reading visible text aloud with controls for repetition and pace."},{"title":"On-demand descriptions","text":"Describe the content of a captured image and indicate uncertainty."},{"title":"Accessible capture controls","text":"Evaluate usable camera controls and feedback with assistive technology."}]','[{"title":"Read a printed notice","text":"Capture a notice to hear the visible text."},{"title":"Explore a photograph","text":"Request a brief description to understand the general scene."}]',false,'Co-design a low-risk reading prototype with blind and low-vision participants. Evaluate privacy and description accuracy before expanding the scope.','concept',true,false,50),
  ('eventease','EventEase','event-planning','A concept for coordinating event schedules, responsibilities and contingencies.','Keep the plan visible as the event changes.','calendar','A single schedule change can affect suppliers, volunteers and guests, especially when each group is using a different checklist.','EventEase would keep decisions, schedules and responsibilities together, with suggestions that organizers can review before sharing updates.','Campus event teams, community organizers and small organizations coordinating gatherings.','[{"title":"Run-of-show planning","text":"Create a shared timeline and see dependencies between tasks."},{"title":"Responsibilities","text":"Assign owners and record what needs confirmation."},{"title":"Contingency drafts","text":"Draft fallback plans for changes to space, timing or attendance."}]','[{"title":"Prepare a workshop","text":"Coordinate presenters, setup and check-in using a shared timeline."},{"title":"Adjust an outdoor meetup","text":"Review what needs to change if the venue moves indoors."}]',true,'Try a checklist and timeline prototype with small events before exploring automated planning suggestions.','concept',true,false,60),
  ('talksign','TalkSign','communication-accessibility','A concept for exploring sign-language accessibility and communication support.','Support more ways to take part in a conversation.','waves','Access to sign-language support varies across settings, and signing conventions depend on language, region and context.','TalkSign would explore narrowly scoped learning and communication aids co-designed with Deaf signers, with user control over when and how assistance is used.','Deaf signers involved in co-design, learners and hearing people looking for more accessible ways to communicate.','[{"title":"Language-specific references","text":"Explore short, reviewed examples for a clearly identified sign language."},{"title":"Practice support","text":"Study and replay examples at a comfortable pace."},{"title":"Consent-led capture","text":"Investigate optional, explicit capture controls for future recognition experiments."}]','[{"title":"Prepare for an introduction","text":"Review community-approved examples before a low-stakes conversation."},{"title":"Practise after class","text":"Revisit a sign-language reference at your own pace."}]',false,'Begin with community-led discovery and reviewed references. Any translation research would require consent, language-specific evaluation and input from Deaf signers.','concept',true,true,70);
