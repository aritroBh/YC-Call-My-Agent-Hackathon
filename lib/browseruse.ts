export type BrowserUsePortalTask = {
  caseId: string;
  carrier: string;
  purpose: "claim_form";
};

export async function queueBrowserUseTask(task: BrowserUsePortalTask) {
  return {
    status: "stubbed",
    message:
      "Browser Use V2 portal automation not active in hackathon build. Wrapper ready for sponsor key.",
    task
  };
}
