// The wording of the emails Expenzaar sends.

function codeEmail(purpose, code) {
  const reason =
    purpose === "register"
      ? "to confirm your email and finish creating your account"
      : "to choose a new password";
  const subject = `${code} is your Expenzaar code`;
  const text = [
    `Your Expenzaar code is ${code}`,
    "",
    `Enter it ${reason}. It works for 10 minutes and only once.`,
    "",
    "If you did not ask for this, you can ignore this email. Nobody can use your account without the code.",
  ].join("\n");
  const html = `
    <div style="font-family:Arial,Helvetica,sans-serif;max-width:420px;margin:0 auto;padding:24px;color:#111">
      <h2 style="margin:0 0 16px">Expenzaar</h2>
      <p style="margin:0 0 8px">Your code is</p>
      <p style="margin:0 0 16px;font-size:34px;font-weight:700;letter-spacing:8px">${code}</p>
      <p style="margin:0 0 8px">Enter it ${reason}. It works for 10 minutes and only once.</p>
      <p style="margin:16px 0 0;color:#666;font-size:13px">If you did not ask for this, you can ignore this email. Nobody can use your account without the code.</p>
    </div>`;
  return { subject, text, html };
}

module.exports = { codeEmail };