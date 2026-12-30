# Promptfoo

The promptfoo CLI, run by a test. The package owns the folder and the environment of each run. The config, the providers and the assertions belong to the test, and their meaning belongs to promptfoo.

## Language

**Folder**:
A temporary folder with the files that the test gives. The commands of the test run in it one after the other, and it holds the promptfoo database that they share. The type is `PromptfooFolder`.
_Avoid_: Workspace, sandbox (a run can still reach the network and the disk)

**Run**:
One start of the promptfoo command in the folder, from its start to its exit.
_Avoid_: Eval (one kind of run)

**Eval**:
A run of `promptfoo eval`: it gives each test case to each provider and checks the answers.
_Avoid_: Test (the `node:test` test that holds the folder)

**Row**:
The result of one test case for one provider and one prompt, in `results` of the summary.
_Avoid_: Result (the summary also has this name for its list)

**Summary**:
What an eval gives: the rows, and the metrics of the run. The type is `EvaluateSummaryV3` of promptfoo.
_Avoid_: Report, output (the text that a provider gives)

**Provider**:
What answers a prompt in an eval, as promptfoo uses the word: a model, a file of the folder, or `echo`, which answers with the prompt.
_Avoid_: Model (one kind of provider)
