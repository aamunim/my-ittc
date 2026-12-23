{{-- The page counts its own visits (App\Support\Usage). Not in the app, which does so itself. --}}
@unless (App\Support\Learn::inApp())
<script src="{{ asset('js/count.js') }}?v={{ filemtime(public_path('js/count.js')) }}" data-to="{{ route('count') }}" @isset($who) data-who="{{ App\Support\Usage::pass($who) }}" @endisset @if ($ga ?? null) data-ga="{{ $ga }}" @endif defer></script>
@endunless
