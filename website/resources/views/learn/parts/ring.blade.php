{{-- $part of 100 as a ring, with what the slot says in it. --}}
<div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52"/>@if ($part > 0)<circle class="v" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray="{{ min(100, (int) $part) }} 100"/>@endif</svg><p class="mk">{{ $n }}<em>{{ $of }}</em></p></div>
