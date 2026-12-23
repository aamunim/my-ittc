{{-- A teacher's duties, given to another for good. --}}
@php use App\Support\Local; @endphp
<header>@include('staff.lms.face', ['name' => $t->t('name'), 'id' => $t->id])<div><h2>{{ __('Hand over') }}</h2><small>{{ __('What :name does goes to someone else.', ['name' => $t->t('name')]) }}</small></div></header>
<form method="post" action="{{ route('staff.lms.teacher.hand', $t) }}" data-send>@csrf
    <div class="in">
        @if ($others->isEmpty())<p class="note">{{ __('There is no other teacher yet.') }}</p>@endif
        <label class="fld"><span>{{ __('Who takes over') }}</span><select name="to" required><option value="">{{ __('Choose') }}</option>@foreach ($others as $o)<option value="{{ $o->id }}">{{ $o->t('name') }}</option>@endforeach</select></label>
        @if ($subjects->isNotEmpty())<div class="fld picks"><span>{{ __('Subjects, with their classes') }}</span>@foreach ($subjects as $s)<label class="check"><input type="checkbox" name="subjects[]" value="{{ $s->id }}" checked><span>{{ $s->t('name') }}@if ($s->mine)<small>{{ trans_choice(':n class in the routine|:n classes in the routine', $s->mine, ['n' => Local::digits($s->mine)]) }}</small>@endif</span></label>@endforeach</div>@endif
        @if ($schools->isNotEmpty())<div class="fld picks"><span>{{ __('Practice Teaching schools') }}</span>@foreach ($schools as $s)<label class="check"><input type="checkbox" name="schools[]" value="{{ $s->id }}" checked><span>{{ $s->t('name') }}<small>{{ trans_choice(':n trainee|:n trainees', $s->students_count, ['n' => Local::digits($s->students_count)]) }}</small></span></label>@endforeach</div>@endif
        @if ($subjects->isEmpty() && $schools->isEmpty())<p>{{ __('This teacher has no subject, class or school.') }}</p>@endif
        <label class="onoff"><span class="switch"><input type="checkbox" name="both" value="1"></span><span><b>{{ __('Both teach the subjects') }}</b><small>{{ __('This teacher keeps the subjects too; the classes go to the other.') }}</small></span></label>
        <label class="onoff"><span class="switch"><input type="checkbox" name="stop" value="1"></span><span><b>{{ __('This teacher no longer enters the LMS') }}</b><small>{{ __('What they marked, answered and observed stays under their name.') }}</small></span></label>
    </div>
    <footer><button class="btn">{{ __('Hand over') }}</button></footer>
</form>
