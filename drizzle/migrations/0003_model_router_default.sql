-- Model router upgrade: a plan without its own Gemini model now defaults to Gemini 3.8 Flash
-- instead of the hardcoded Gemini 3.1 Flash Lite. Existing plan rows keep the model they already have.
alter table public.plans alter column gemini_slug set default 'google/gemini-3.8-flash';
