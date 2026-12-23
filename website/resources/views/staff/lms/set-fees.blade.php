@php
    use App\Support\{Learn, Local};
    $says = ['none' => __('The LMS says nothing about fees'), 'remind' => __('A yellow message at the top, everything open'), 'limit' => __('Choose below what stays open'), 'lock' => __('Opens by itself once they pay')];
    $sum = ['amount' => Local::money(4500)];
    $always = [__('Routine and notices'), __('Questions and answers')];
@endphp
<div class="fees">
    <form class="lms" method="post" action="{{ route('staff.lms.settings') }}" data-auto data-owing="{{ json_encode($owing) }}" data-of="{{ $count }}">@csrf @method('PUT')
        <fieldset class="ways"><legend>{{ __('When fees are overdue') }}</legend>
            @foreach (Learn::ACTS as $key => $label)<label><input type="radio" name="act" value="{{ $key }}" @checked($fee['act'] === $key) @if ($key === 'lock') data-sure="{{ __('Close the whole LMS for everyone this rule touches?') }}" @endif><b>{{ __($label) }}</b><small>{{ $says[$key] }}</small></label>@endforeach
        </fieldset>
        <div class="part"><label for="days">{{ __('How many days after the date of the instalment') }}</label><input type="range" min="0" max="60" value="{{ $fee['days'] }}" data-twin="days" aria-label="{{ __('Number of days') }}"><input id="days" type="number" name="days" min="0" max="365" value="{{ $fee['days'] }}" required></div>
        <div class="part"><label for="min">{{ __('When at least this much is due (taka)') }}</label><input type="range" min="0" max="20000" step="500" value="{{ $fee['min'] }}" data-twin="min" aria-label="{{ __('Amount') }}"><input id="min" type="number" name="min" min="0" max="1000000" value="{{ $fee['min'] }}" required></div>
        <p role="status"><b data-touches>{{ __('It now touches :n of :count trainees.', ['n' => Local::digits($caught), 'count' => Local::digits($count)]) }}</b></p>
        <p class="muted">{{ __('To leave someone out, open their page and turn on "Exempt from the fee rule".') }} <a href="{{ route('staff.lms.students', ['show' => 'fee']) }}">{{ __('Trainees with something overdue') }}</a></p>
        <fieldset class="keeps"><legend>{{ __('What stays open') }}</legend><input type="hidden" name="open[]" value="">
            @foreach (Learn::PARTS as $key => $label)<label class="onoff"><span class="switch"><input type="checkbox" name="open[]" value="{{ $key }}" @checked(in_array($key, $fee['open']))></span><b>{{ __($label) }}</b></label>@endforeach
        </fieldset>
    </form>
    <aside aria-label="{{ __('What the trainee sees') }}"><p class="muted">{{ __('What the trainee sees') }}</p>
        <div class="phone"><div class="see"><div class="in">
            <div class="shutall"><x-icon name="lock"/><h2>{{ __('Closed until the fee is paid') }}</h2><p>{{ __(':amount is overdue. It opens by itself about a minute after you pay.', $sum) }}</p><span class="btn blue">{{ __('Pay :amount', $sum) }}</span></div>
            <div class="ajar"><div class="note"><b>{{ __(':amount is :days days overdue', $sum + ['days' => Local::digits(20)]) }}</b><span class="if-remind">{{ __('Your classes stay open. Please pay when you can.') }}</span><span class="if-limit">{{ __('Some parts are closed until it is paid.') }}</span></div>
                <h2>Academic</h2>
                <ul>@foreach (Learn::PARTS as $key => $label)<li class="p-{{ $key }}"><x-icon name="done"/><x-icon name="lock"/>{{ __($label) }}</li>@endforeach @foreach ($always as $label)<li><x-icon name="done"/>{{ $label }}</li>@endforeach</ul></div>
        </div></div></div>
    </aside>
</div>
