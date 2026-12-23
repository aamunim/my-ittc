{{-- The menu as large icons, on a phone. $badges: [route => how many wait]. --}}
<nav class="tiles" aria-label="{{ __('Menu') }}">
    @foreach ([...array_slice(App\Support\Learn::menu(), 1), $me->isTeacher() ? ['calendar', __('Class routine'), 'learn.routine'] : ['calendar', __('My attendance'), 'learn.attendance']] as [$icon, $label, $to])
        <a href="{{ route($to) }}"><x-icon :name="$icon"/><span>{{ $label }}</span>@if ($n = $badges[$to] ?? 0)<b>{{ App\Support\Local::digits(min($n, 99)) }}</b>@endif</a>
    @endforeach
</nav>
