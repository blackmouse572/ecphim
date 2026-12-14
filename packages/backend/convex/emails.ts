// Auth emails sent through Resend's HTTP API. Plain fetch, so it runs in the
// default Convex runtime without the Node SDK.

const escapeHtml = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

const layout = (heading: string, body: string, url: string, cta: string) => `
<div style="font-family:system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#111">
  <h1 style="font-size:20px;margin:0 0 16px">${escapeHtml(heading)}</h1>
  <p style="font-size:14px;line-height:1.6;margin:0 0 24px">${escapeHtml(body)}</p>
  <a href="${escapeHtml(url)}" style="display:inline-block;background:#7c3aed;color:#fff;padding:10px 18px;border-radius:10px;text-decoration:none;font-size:14px">${escapeHtml(cta)}</a>
  <p style="font-size:12px;color:#666;margin:24px 0 0">Nếu bạn không yêu cầu, hãy bỏ qua email này.</p>
</div>`;

const send = async (to: string, subject: string, html: string) => {
  const token = process.env.RESEND_TOKEN;
  const from = process.env.RESEND_FROM;
  if (!(token && from)) {
    throw new Error(
      "RESEND_TOKEN and RESEND_FROM must be set in the Convex deployment env",
    );
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from, to, subject, html }),
  });

  if (!response.ok) {
    throw new Error(
      `Failed to send "${subject}" email: ${response.status} ${await response.text()}`,
    );
  }
};

export const sendVerificationEmail = (to: string, url: string) =>
  send(
    to,
    "Xác nhận email EcPhim",
    layout(
      "Xác nhận email của bạn",
      "Nhấn nút bên dưới để xác nhận email và hoàn tất đăng ký tài khoản EcPhim. Liên kết có hiệu lực trong 1 giờ.",
      url,
      "Xác nhận email",
    ),
  );

export const sendResetPasswordEmail = (to: string, url: string) =>
  send(
    to,
    "Đặt lại mật khẩu EcPhim",
    layout(
      "Đặt lại mật khẩu",
      "Nhấn nút bên dưới để chọn mật khẩu mới cho tài khoản EcPhim. Liên kết có hiệu lực trong 1 giờ.",
      url,
      "Đặt lại mật khẩu",
    ),
  );
