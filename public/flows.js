// Handovers between departments that can be proven from the records, in time order. The office replays
// them and the task desk lists them. They are added by hand: nothing writes here on its own.
//
//   kind      review    the source task's own deliverable reviews the other side's material; nothing on
//                       record shows that the other side saw it
//             sent      a record shows it was handed to the target task
//             received  the target task's own status line says it took the result in
//   what      the thing that was handed over, as a noun
//   says      its conclusion, in one sentence
//   file      the document itself, inside the source task's folder
//   made      when it was finished, "YYYY-MM-DD HH:MM"
//   via       who passed it on, if that is on record
//   got       when the other side reported back, and `reply` what it reported (received only)
//   evidence  where all of this can be checked: files and times, never absolute paths, tokens or codes
window.MachFlows = [];
