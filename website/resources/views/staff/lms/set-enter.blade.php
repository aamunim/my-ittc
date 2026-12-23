@php
    use App\Support\{Learn, Local};
    $says = ['off' => __('Nobody can enter, and the LMS is not in the menu'), 'test' => __('Only teachers and the rolls written below can enter'), 'on' => __('All active trainees can enter')];
    $sure = ['off' => __('Close the LMS for everyone now?'), 'on' => __('Open the LMS to all active trainees now?')];
@endphp
<div class="lms">
    <form method="post" action="{{ route('staff.lms.settings') }}" data-auto>@csrf @method('PUT')
        <fieldset class="ways across"><legend>{{ __('LMS on or off') }}</legend>
            @foreach (Learn::STATES as $key => $label)<label><input type="radio" name="state" value="{{ $key }}" @checked($state === $key) @isset($sure[$key]) data-sure="{{ $sure[$key] }}" @endisset><b>{{ __($label) }}</b><small>{{ $says[$key] }}</small></label>@endforeach
        </fieldset>
        <label class="fld"><span>{{ __('Rolls on trial (with commas or on separate lines)') }}</span><textarea name="testers" rows="2" maxlength="2000">{{ Learn::raw('testers') }}</textarea></label>
    </form>
    <div id="trial" data-fresh>
        @if ($found->isNotEmpty())<p class="muted">{{ trans_choice(':n trainee is on trial.|:n trainees are on trial.', $found->count(), ['n' => Local::digits($found->count())]) }}</p>
            <ul class="names">@foreach ($found->take(12) as $s)<li>@include('staff.lms.face', ['name' => $s->name, 'id' => $s->id]){{ $s->name }}</li>@endforeach @if ($found->count() > 12)<li>{{ __('And :n more.', ['n' => Local::digits($found->count() - 12)]) }}</li>@endif</ul>@endif
        @if ($unknown)<p class="strip y">{{ __('No active trainee has this roll: :rolls', ['rolls' => Local::digits(implode(', ', array_slice($unknown, 0, 12)))]) }}</p>@endif
    </div>
</div>
