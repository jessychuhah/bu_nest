import Image from "next/image";

export default function ProfileAvatar({ name, src, size = "h-11 w-11", className = "" }) {
  return (
    <Image
      src={src || "/images/profile-placeholder.svg"}
      alt={`${name || "Student"} profile`}
      width={56}
      height={56}
      unoptimized
      className={`${size} shrink-0 rounded-full object-cover ${className}`}
      onError={(event) => {
        event.currentTarget.src = "/images/profile-placeholder.svg";
      }}
    />
  );
}
