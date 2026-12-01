# RoleMatch with Ollama

A quiz web app that matches students to software-team roles
(Requirements Engineer, Configuration Manager, System Designer,
UX Designer, QA Tester). Built for the CS-670-A Research Project Seminar
at Sacred Heart University.

## What's new in this version
- 4 fixed questions + 8 adaptive questions written live by a local
  Gemma model (`gemma3:4b`) through Ollama
- Output validation and fallback to the original questions
- Fix for the last answer being left out of scoring
- SHU ID/email validation, shuffled answer options, varied role remarks

## Run it locally
1. Install Node.js and Ollama, then run `ollama pull gemma3:4b`
2. `npm install`
3. `npm start`