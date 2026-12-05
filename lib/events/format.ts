export function formatFee(feeBdt: number): string {
  if (feeBdt <= 0) return "Free";
  return `BDT ${feeBdt.toLocaleString("en-US")}`;
}

export function formatPrize(prizeBdt: number): string {
  if (prizeBdt <= 0) return "No cash prize";
  return `BDT ${prizeBdt.toLocaleString("en-US")}`;
}

export function formatDeadlineCountdown(
  deadline: Date,
  now: Date = new Date()
): string {
  const diffMs = deadline.getTime() - now.getTime();
  if (diffMs <= 0) return "Deadline closed";
  const hours = Math.floor(diffMs / (1000 * 60 * 60));
  if (hours < 24) {
    return hours <= 1 ? "Less than 1 hour left" : `${hours} hours left`;
  }
  const days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  return days === 1 ? "1 day left" : `${days} days left`;
}

export function formatEventTypeLabel(eventType: string): string {
  switch (eventType) {
    case "COMPETITION":
      return "Competition";
    case "SEMINAR":
      return "Seminar";
    case "WORKSHOP":
      return "Workshop";
    case "HACKATHON":
      return "Hackathon";
    default:
      return eventType;
  }
}

export function formatDateTimeUtc(date: Date): string {
  return date.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  });
}

export function isDeadlinePassed(deadline: Date): boolean {
  return deadline.getTime() < Date.now();
}

export function isDeadlineUrgent(deadline: Date): boolean {
  const diff = deadline.getTime() - Date.now();
  return diff > 0 && diff <= 3 * 24 * 60 * 60 * 1000;
}

export function getDefaultEventDates(): {
  registrationDeadline: Date;
  eventStart: Date;
  eventEnd: Date;
} {
  const now = Date.now();
  return {
    registrationDeadline: new Date(now + 5 * 24 * 60 * 60 * 1000),
    eventStart: new Date(now + 7 * 24 * 60 * 60 * 1000),
    eventEnd: new Date(now + 7 * 24 * 60 * 60 * 1000 + 4 * 60 * 60 * 1000),
  };
}
