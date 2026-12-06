// The supplied logo image includes both the mark and the Symmetry wordmark.
export default function Logo({ size = 28 }) {
  return (
    <img
      className="block flex-none"
      src={`${import.meta.env.BASE_URL}Logo.png`}
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
    />
  );
}
