import { Random } from "alchemy/Random";

/**
 * What the media processor signs in with. Alchemy generates and keeps it, and
 * hands the same value to the server and the processor.
 */
export const ProcessorToken = Random("MediaProcessorToken");
