import { connection } from "next/server";

/**
 * Loads data for a prerendered section without letting an outage fail the build.
 *
 * When neither the catalog nor a provider answers while building, the section is left out of the
 * prerendered page and loads for the first visitor, behind its own skeleton. At
 * any other time the error goes to the error page as usual.
 */
export async function orWhenVisited<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (error) {
    if (process.env.NEXT_PHASE !== "phase-production-build") throw error;
    console.warn("[build] No anime data, so one section waits for a visitor.");
    // Never resolves while building: that is what leaves the section out.
    await connection();
    return load();
  }
}
