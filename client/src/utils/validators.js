const isValidEmail = (email) => {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(String(email || "").trim());
};
const isValidIndianPhone = (phone) => {
  const cleanPhone = phone.replace(/\D/g, "");
  return /^[6-9]\d{9}$/.test(cleanPhone);
};
const isValidIndianPincode = (pincode) => {
  return /^[1-9][0-9]{5}$/.test(pincode.trim());
};
export {
  isValidEmail,
  isValidIndianPhone,
  isValidIndianPincode
};
