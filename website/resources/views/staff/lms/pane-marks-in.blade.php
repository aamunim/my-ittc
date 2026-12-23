{{-- One part of the marks from an Excel file. It is looked at on a page of its own before it is saved, so this form is sent as any other. --}}
@php use App\Support\{Gradebook, Local}; @endphp
<header><div><small class="subj {{ $subject->colour() }}"><i></i>{{ $subject->t('name') }}</small><h2>{{ __('Marks from Excel') }}</h2><small>{{ $batch->label() }}. {{ __('You see what changes before it is saved.') }}</small></div></header>
<form method="post" action="{{ route('staff.lms.grades.import', [$subject, $batch]) }}" enctype="multipart/form-data">@csrf
    <div class="in">
        <label class="fld"><span>{{ __('Which marks') }}</span><select name="part">@foreach ($split as $part => $most)<option value="{{ $part }}" @selected(old('part', 'mid') === $part)>{{ Gradebook::names()[$part] }}, {{ __('of :n', ['n' => Local::digits($most)]) }}</option>@endforeach</select></label>
        <label class="fld"><span>{{ __('Excel or CSV file') }}</span><input type="file" name="file" accept=".xlsx,.csv,.txt"></label>
        <label class="fld"><span>{{ __('Or copy the cells from Excel and paste them here') }}</span><textarea name="text" rows="6">{{ old('text') }}</textarea></label>
        <p class="muted">{{ __('One column has the rolls and one the marks. Empty marks are passed over.') }} {{ __('An Excel file with the rolls is under "Get Excel".') }}</p>
    </div>
    <footer><button class="btn">{{ __('Look at the changes') }}</button></footer>
</form>
