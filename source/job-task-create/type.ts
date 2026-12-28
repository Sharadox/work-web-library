/** Which of the job's optional tasks to make. */
export interface JobTaskCreateOptions {
  /** The keys of the optional job task templates chosen for this job (`installation`); none by default. */
  optionalKeys?: readonly string[];
}
