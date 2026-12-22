@php $other = App\Support\Local::bangla() ? 'en' : 'bn'; @endphp
{{-- A preview of unsaved work has no other language to go to. --}}
@if (! request()->is('staff/home/*', 'staff/content/*'))<a class="lang" href="{{ $site->otherLanguage() }}" lang="{{ $other }}" hreflang="{{ $other }}"><svg class="i" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/></svg>{{ $other === 'en' ? 'English' : 'বাংলা' }}</a>@endif
