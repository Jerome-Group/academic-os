# Triage Labels

The skills speak in terms of canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

Maintained triage queues use one state and one category. A `wayfinder:<type>` label is
the category for wayfinding tickets. Add labels explicitly when entering a queue that uses them.

## State — where the issue is in its life

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

## Category — what kind of thing it is

| Label in mattpocock/skills | Label in our tracker | Meaning                                        |
| -------------------------- | -------------------- | ---------------------------------------------- |
| `enhancement`              | `task`               | A change someone already wants made            |
| —                          | `decision`           | A question that needs a durable decision |
| `bug`                      | `bug`                | Something is behaving wrongly                  |

`decision` is a category the skills do not have. `enhancement` is not part of this vocabulary and
no longer exists here — GitHub creates it on every new repository and the closed set deletes it. A
skill that names it means `task`.

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from these tables.

## Applying labels

Issue forms may set their own labels. For a structured queue created by CLI, add its labels
with `gh issue create --label needs-triage --label <category>` or select a more specific state.
The repository-repair and wayfinding routes classify the issues they create.
