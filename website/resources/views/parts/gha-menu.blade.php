{{-- Every page of the site in its groups. --}}
@php $here = url()->current(); @endphp
<nav class="groups" aria-label="{{ __('Main menu') }}">
    @foreach ($site->menu() as $group)
        <div>
            <h2>{{ $group['label'] }}</h2>
            <ul>@foreach ($group['items'] as [$label, $url])<li><a href="{{ $url }}" @if ($here === $url) aria-current="page" @endif>{{ $label }}</a></li>@endforeach</ul>
        </div>
    @endforeach
    <div>
        <h2>{{ __('Contact') }}</h2>
        <ul>
            <li><a href="{{ route('contact') }}" @if ($here === route('contact')) aria-current="page" @endif>{{ __('Contact') }}</a></li>
            @foreach ($site->links(urgent: false) as $link)<li><a href="{{ $link->href() }}">{{ $link->t('label') }}</a></li>@endforeach
            @if (App\Support\Learn::state() === 'on')<li><a href="{{ route('learn.today') }}">{{ __('LMS') }}</a></li>@endif
            <li><a href="{{ route('teachers.index') }}">{{ __("Teachers' repository") }}</a></li>
            <li><a href="{{ route('staff.login') }}" rel="nofollow">Staff only</a></li>
        </ul>
    </div>
</nav>
